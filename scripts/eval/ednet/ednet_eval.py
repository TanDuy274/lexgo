"""
Kiểm chứng mô hình năng lực của Lexgo trên dữ liệu người học TOEIC thật: EdNet-KT1 (Choi và cộng sự, AIED 2020;
https://github.com/riiid/ednet; giấy phép CC BY-NC 4.0, chỉ dùng cho nghiên cứu). Dữ liệu không nằm trong repo:
tải KT1 (khoảng 1,2 GB) và Contents (link trong README của EdNet), đặt vào data/ednet/ (thư mục data/ đã nằm trong
.gitignore) với tên kt1.zip và contents.zip.

Nguyên tắc:
  - Dùng đúng hằng số và hàm của analytics-svc (app/services/mastery.py), KHÔNG chỉnh tham số nào trên EdNet.
    Mỗi Part (1-7) là một chiều năng lực; c = 0,33 cho Part 2, 0,25 cho Part khác; độ khó mọi câu bắt đầu
    từ 0 và hiệu chỉnh trực tuyến; độ trôi Q cộng theo buổi học (câu cách câu trước hơn 30 phút là buổi mới).
  - Đánh giá prequential: trước mỗi câu trả lời, mô hình dự đoán xác suất đúng rồi mới cập nhật, nên mọi dự
    đoán đều trên dữ liệu chưa thấy. Câu trả lời của các học viên được xử lý theo đúng thứ tự thời gian.
  - Hai bài toán:
      A. Dự đoán câu kế tiếp: AUC, RMSE, log loss.
      B. Dự đoán số câu đúng trong 30 câu kế tiếp của mỗi kỹ năng (Nghe = Part 1-4, Đọc = Part 5-7), sát với
         dự đoán điểm: sai số tuyệt đối (điểm phần trăm) và độ phủ của khoảng dự đoán 80% (gồm cả độ bất định
         của năng lực và nhiễu nhị thức của 30 câu).

    python scripts/eval/ednet/ednet_eval.py --kt1 data/ednet/kt1.zip --contents data/ednet/contents.zip
    # mặc định 5.000 học viên, seed 2026 (đúng số liệu trong báo cáo); khoảng 5 phút
"""
import argparse
import csv
import io
import math
import random
import subprocess
import sys
import zipfile
from collections import defaultdict, deque
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "apps" / "analytics-svc"))
from app.services import mastery  # noqa: E402

OUT = Path(__file__).resolve().parent / "output"
LISTENING = {1, 2, 3, 4}
SESSION_GAP_MS = 30 * 60 * 1000
MIN_ANSWERS = 200      # chỉ lấy học viên có ít nhất 200 câu trả lời
MAX_PER_USER = 2000    # cắt bớt học viên làm rất nhiều để không lấn át mẫu
BLOCK = 30             # số câu của khối kế tiếp mỗi kỹ năng (bài toán B)
CHECK_EVERY = 50       # mốc dự đoán của bài toán B: sau mỗi 50 câu của học viên
LOOKAHEAD = 300        # khối kế tiếp phải nằm trong 300 câu tiếp theo của học viên
Z80 = 1.28
PRIOR_N = 5            # số câu "ảo" của tỉ lệ đúng tích lũy (kéo về tỉ lệ đúng chung khi còn ít câu)
RECENT = 20            # cửa sổ của baseline "tỉ lệ đúng 20 câu gần nhất"


def load_questions(path):
    with zipfile.ZipFile(path) as z, z.open("contents/questions.csv") as f:
        rows = csv.DictReader(io.TextIOWrapper(f, "utf-8"))
        return {r["question_id"]: (r["correct_answer"], int(r["part"])) for r in rows if r["part"] in "1234567"}


def load_users(path, questions, n_users, seed):
    """Lấy ngẫu nhiên (theo seed) các học viên có >= MIN_ANSWERS câu trả lời hợp lệ."""
    z = zipfile.ZipFile(path)
    cands = [i for i in z.infolist() if i.filename.endswith(".csv") and i.file_size >= MIN_ANSWERS * 30]
    rng = random.Random(seed)
    rng.shuffle(cands)
    users = []
    for info in cands:
        seq = []
        for r in csv.DictReader(io.TextIOWrapper(z.open(info), "utf-8")):
            q = questions.get(r["question_id"])
            if not q or not r["user_answer"]:
                continue
            seq.append((int(r["timestamp"]), r["question_id"], q[1], int(r["user_answer"] == q[0])))
        if len(seq) >= MIN_ANSWERS:
            seq.sort(key=lambda e: e[0])
            users.append((info.filename.split("/")[-1][:-4], seq[:MAX_PER_USER]))
            if len(users) == n_users:
                break
    return users, len(cands)


class IrtModel:
    """Năng lực theo Part + độ khó câu hiệu chỉnh trực tuyến. kind = "lexgo" (Kalman + độ trôi theo buổi, đúng
    mastery.update_theta_se / attempt_drift) hoặc "elo_fixed" (Elo bước cố định: K = 0,4 / 0,25 / 0,15,
    SE = 1/sqrt(sum p(1-p)), cách cập nhật đơn giản thường gặp)."""

    def __init__(self, kind):
        self.kind = kind
        self.theta = defaultdict(float)
        self.se = {}
        self.n = defaultdict(int)
        self.sum_pq = defaultdict(float)
        self.in_session = defaultdict(int)
        self.b = defaultdict(float)
        self.nb = defaultdict(int)

    def new_session(self, u):
        for part in range(1, 8):
            self.in_session[(u, part)] = 0

    def predict(self, u, part, q):
        return mastery.prob(self.theta[(u, part)], self.b[q], mastery.c_for_part(part))

    def state(self, u, part):
        if self.kind == "lexgo":
            return self.theta[(u, part)], self.se.get((u, part), mastery.PRIOR_SE)
        s = self.sum_pq[(u, part)]
        return self.theta[(u, part)], (1 / math.sqrt(s) if s > 0 else 1.0)

    def update(self, u, part, q, y, p):
        key, c, b = (u, part), mastery.c_for_part(part), self.b[q]
        if self.kind == "lexgo":
            drift = mastery.attempt_drift(self.in_session[key])
            self.theta[key], self.se[key] = mastery.update_theta_se(self.theta[key], self.se.get(key), y, b, c, drift)
            self.in_session[key] += 1
        else:
            n = self.n[key]
            k = 0.4 if n < 20 else (0.25 if n < 60 else 0.15)
            self.theta[key] = max(mastery.THETA_MIN, min(mastery.THETA_MAX, self.theta[key] + k * (y - p)))
            self.sum_pq[key] += p * (1 - p)
        self.n[key] += 1
        self.b[q] = mastery.update_b(b, self.nb[q], y, p)
        self.nb[q] += 1

    def block_interval(self, u, items):
        """Số câu đúng kỳ vọng trên `items` [(q, part)] và khoảng dự đoán 80% (năng lực + nhiễu nhị thức)."""
        by_part = defaultdict(list)
        for q, part in items:
            by_part[part].append(q)
        e = lo2 = hi2 = var_b = 0.0
        for part, qs in by_part.items():
            th, se = self.state(u, part)
            c = mastery.c_for_part(part)
            ps = [mastery.prob(th, self.b[q], c) for q in qs]
            ej = sum(ps)
            lo = sum(mastery.prob(max(mastery.THETA_MIN, th - Z80 * se), self.b[q], c) for q in qs)
            hi = sum(mastery.prob(min(mastery.THETA_MAX, th + Z80 * se), self.b[q], c) for q in qs)
            e += ej
            lo2 += (ej - lo) ** 2
            hi2 += (hi - ej) ** 2
            var_b += sum(p * (1 - p) for p in ps)
        self.last_var_b = var_b
        return e, e - math.sqrt(lo2 + Z80 ** 2 * var_b), e + math.sqrt(hi2 + Z80 ** 2 * var_b)


def auc(preds, ys):
    pairs = sorted(zip(preds, ys))
    n1 = sum(ys)
    n0 = len(ys) - n1
    rank_sum, i = 0.0, 0
    while i < len(pairs):
        j = i
        while j < len(pairs) and pairs[j][0] == pairs[i][0]:
            j += 1
        avg_rank = (i + j + 1) / 2
        rank_sum += avg_rank * sum(y for _, y in pairs[i:j])
        i = j
    return (rank_sum - n1 * (n1 + 1) / 2) / (n1 * n0)


def scores(preds, ys):
    eps = 1e-6
    rmse = math.sqrt(sum((p - y) ** 2 for p, y in zip(preds, ys)) / len(ys))
    ll = -sum(y * math.log(max(p, eps)) + (1 - y) * math.log(max(1 - p, eps)) for p, y in zip(preds, ys)) / len(ys)
    return {"auc": auc(preds, ys), "rmse": rmse, "logloss": ll}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--kt1", default=str(ROOT / "data" / "ednet" / "kt1.zip"))
    ap.add_argument("--contents", default=str(ROOT / "data" / "ednet" / "contents.zip"))
    ap.add_argument("--users", type=int, default=5000)
    ap.add_argument("--seed", type=int, default=2026)
    args = ap.parse_args()
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")

    questions = load_questions(args.contents)
    users, n_cands = load_users(args.kt1, questions, args.users, args.seed)
    print(f"{len(users)} học viên (trong {n_cands} học viên có từ {MIN_ANSWERS} dòng)", flush=True)

    # Sự kiện của mọi học viên theo thứ tự thời gian (độ khó câu được nhiều người cùng hiệu chỉnh như hệ thống thật)
    events = sorted((ts, ui, k) for ui, (_, seq) in enumerate(users) for k, (ts, _, _, _) in enumerate(seq))
    models = {"lexgo": IrtModel("lexgo"), "elo_fixed": IrtModel("elo_fixed")}
    item_ok = defaultdict(int)
    item_n = defaultdict(int)
    acc_ok = defaultdict(int)
    acc_n = defaultdict(int)
    recent = defaultdict(lambda: deque(maxlen=RECENT))
    glob_ok = glob_n = 0
    last_ts = {}
    preds = defaultdict(list)
    ys, who, after50, item50 = [], [], [], []
    blocks = defaultdict(list)  # (model, skill) -> [(dự đoán, cận dưới, cận trên, thực tế)]
    floors = defaultdict(list)

    for ts, ui, k in events:
        _, q, part, y = users[ui][1][k]
        if ui not in last_ts or ts - last_ts[ui] > SESSION_GAP_MS:
            for m in models.values():
                m.new_session(ui)
        last_ts[ui] = ts

        # Bài toán B: mốc dự đoán khối 30 câu kế tiếp của từng kỹ năng
        if k > 0 and k % CHECK_EVERY == 0:
            seq = users[ui][1]
            future = seq[k:k + LOOKAHEAD]
            g = glob_ok / glob_n if glob_n else 0.65
            for skill, parts in (("listening", LISTENING), ("reading", {5, 6, 7})):
                items = [(fq, fp, fy) for _, fq, fp, fy in future if fp in parts][:BLOCK]
                if len(items) < BLOCK:
                    continue
                obs = sum(fy for _, _, fy in items)
                for name, m in models.items():
                    e, lo, hi = m.block_interval(ui, [(fq, fp) for fq, fp, _ in items])
                    blocks[(name, skill)].append((e, lo, hi, obs, ui))
                # Sai số tối thiểu do nhiễu nhị thức của 30 câu (kể cả khi biết đúng xác suất): E|O - E| khoảng
                # sqrt(2/pi) x sqrt(sum p(1-p)), lấy p của mô hình Lexgo
                floors[skill].append(math.sqrt(2 / math.pi) * math.sqrt(models["lexgo"].last_var_b))
                # Baseline: tỉ lệ đúng tích lũy theo Part (kèm khoảng chỉ có nhiễu nhị thức)
                e = var = 0.0
                for _, fp, _ in items:
                    p = (acc_ok[(ui, fp)] + PRIOR_N * g) / (acc_n[(ui, fp)] + PRIOR_N)
                    e += p
                    var += p * (1 - p)
                h = Z80 * math.sqrt(var)
                blocks[("running_acc", skill)].append((e, e - h, e + h, obs, ui))
                # Baseline: tỉ lệ đúng 20 câu gần nhất theo Part
                e = 0.0
                for _, fp, _ in items:
                    r = recent[(ui, fp)]
                    e += (sum(r) + PRIOR_N * g) / (len(r) + PRIOR_N)
                blocks[("recent_acc", skill)].append((e, None, None, obs, ui))

        # Bài toán A: dự đoán trước, cập nhật sau
        g = glob_ok / glob_n if glob_n else 0.65
        p_item = (item_ok[q] + PRIOR_N * g) / (item_n[q] + PRIOR_N)
        p_acc = (acc_ok[(ui, part)] + PRIOR_N * g) / (acc_n[(ui, part)] + PRIOR_N)
        r = recent[(ui, part)]
        p_recent = (sum(r) + PRIOR_N * g) / (len(r) + PRIOR_N)
        p_models = {name: m.predict(ui, part, q) for name, m in models.items()}
        for name, p in (("item_only", p_item), ("running_acc", p_acc), ("recent_acc", p_recent), *p_models.items()):
            preds[name].append(p)
        ys.append(y)
        who.append(ui)
        after50.append(k >= 50)
        item50.append(item_n[q] >= 50)  # câu đã có từ 50 lượt trả lời (độ khó đã được hiệu chỉnh)

        for name, m in models.items():
            m.update(ui, part, q, y, p_models[name])
        item_ok[q] += y
        item_n[q] += 1
        acc_ok[(ui, part)] += y
        acc_n[(ui, part)] += 1
        r.append(y)
        glob_ok += y
        glob_n += 1

    # ---------- Kết quả ----------
    OUT.mkdir(parents=True, exist_ok=True)
    names = {"item_only": "Chỉ độ khó câu (tỉ lệ đúng của câu)", "running_acc": "Tỉ lệ đúng tích lũy theo Part",
             "recent_acc": "Tỉ lệ đúng 20 câu gần nhất theo Part", "elo_fixed": "Elo bước cố định",
             "lexgo": "Mô hình Lexgo"}
    rows_a = []
    for key in ("item_only", "running_acc", "recent_acc", "elo_fixed", "lexgo"):
        s_all = scores(preds[key], ys)
        idx = [i for i, a in enumerate(after50) if a]
        s_50 = scores([preds[key][i] for i in idx], [ys[i] for i in idx])
        idx = [i for i, a in enumerate(item50) if a]
        s_i = scores([preds[key][i] for i in idx], [ys[i] for i in idx])
        rows_a.append({"method": names[key], "auc": round(s_all["auc"], 4), "rmse": round(s_all["rmse"], 4),
                       "logloss": round(s_all["logloss"], 4), "auc_after50": round(s_50["auc"], 4),
                       "rmse_after50": round(s_50["rmse"], 4), "auc_item50": round(s_i["auc"], 4),
                       "rmse_item50": round(s_i["rmse"], 4), "n_item50": len(idx)})
    rows_b = []
    for key in ("running_acc", "recent_acc", "elo_fixed", "lexgo"):
        for skill in ("listening", "reading"):
            b = blocks[(key, skill)]
            mae_pp = sum(abs(e - o) for e, _, _, o, _ in b) / len(b) / BLOCK * 100
            row = {"method": names[key], "skill": skill, "n_blocks": len(b), "mae_pp": round(mae_pp, 2),
                   "noise_floor_pp": round(sum(floors[skill]) / len(floors[skill]) / BLOCK * 100, 2)}
            if b[0][1] is not None:
                row["coverage80"] = round(sum(lo <= o <= hi for _, lo, hi, o, _ in b) / len(b), 3)
                row["width_pp"] = round(sum(hi - lo for _, lo, hi, _, _ in b) / len(b) / BLOCK * 100, 1)
            rows_b.append(row)

    # So sánh theo cặp trên từng học viên (đơn vị = học viên): Lexgo trừ phương pháp khác
    def per_user(values):
        acc = defaultdict(list)
        for u, v in values:
            acc[u].append(v)
        return {u: sum(v) / len(v) for u, v in acc.items()}

    eps = 1e-6
    ll = {key: per_user((u, -(y * math.log(max(p, eps)) + (1 - y) * math.log(max(1 - p, eps))))
                        for u, p, y in zip(who, preds[key], ys))
          for key in ("item_only", "running_acc", "recent_acc", "elo_fixed", "lexgo")}
    blk = {key: per_user((b[4], abs(b[0] - b[3]) / BLOCK * 100)
                         for skill in ("listening", "reading") for b in blocks[(key, skill)])
           for key in ("running_acc", "recent_acc", "elo_fixed", "lexgo")}
    rows_p = []
    for metric, table in (("logloss câu kế tiếp", ll), ("sai số khối 30 câu (điểm %)", blk)):
        for other in [k for k in table if k != "lexgo"]:
            d = [table["lexgo"][u] - table[other][u] for u in table["lexgo"] if u in table[other]]
            m = sum(d) / len(d)
            sd = math.sqrt(sum((x - m) ** 2 for x in d) / (len(d) - 1))
            h = 1.96 * sd / math.sqrt(len(d))
            rows_p.append({"metric": metric, "vs": names[other], "diff": round(m, 4), "ci_lo": round(m - h, 4),
                           "ci_hi": round(m + h, 4), "lexgo_better": sum(x < 0 for x in d), "n_users": len(d)})

    n_ans = len(ys)
    first = min(e[0] for e in events)
    last = max(e[0] for e in events)
    try:
        commit = subprocess.run(["git", "rev-parse", "--short", "HEAD"], capture_output=True, text=True,
                                cwd=ROOT).stdout.strip()
    except OSError:
        commit = "?"
    meta = [f"# Kiểm chứng trên EdNet-KT1: {len(users)} học viên, {n_ans} câu trả lời",
            "",
            f"- Chạy lúc {datetime.now():%d/%m/%Y %H:%M}, commit {commit}, seed {args.seed}.",
            f"- Học viên lấy ngẫu nhiên trong {n_cands} học viên có từ {MIN_ANSWERS} câu; tối đa {MAX_PER_USER} câu mỗi người.",
            f"- Thời gian dữ liệu: {datetime.fromtimestamp(first / 1000, timezone.utc):%m/%Y} đến "
            f"{datetime.fromtimestamp(last / 1000, timezone.utc):%m/%Y}; số câu hỏi khác nhau: "
            f"{len({users[ui][1][k][1] for _, ui, k in events})}; tỉ lệ đúng chung {sum(ys) / n_ans:.3f}.",
            "- Không chỉnh tham số trên EdNet; dự đoán trước khi cập nhật (prequential).",
            "- auc_item50 / rmse_item50: chỉ tính các câu đã có từ 50 lượt trả lời trước đó (độ khó đã hiệu chỉnh).",
            "- noise_floor_pp: sai số tối thiểu do nhiễu của 30 câu, kể cả khi biết đúng xác suất đúng của từng câu."]
    lines = meta[:]
    for title, rows in (("A. Dự đoán câu kế tiếp", rows_a),
                        (f"B. Dự đoán số câu đúng trong {BLOCK} câu kế tiếp mỗi kỹ năng (mốc mỗi {CHECK_EVERY} câu)", rows_b),
                        ("So sánh theo cặp trên từng học viên (Lexgo trừ phương pháp khác; âm là Lexgo tốt hơn)", rows_p)):
        lines += ["", f"## {title}", ""]
        cols = list(dict.fromkeys(c for r in rows for c in r))
        lines.append("| " + " | ".join(cols) + " |")
        lines.append("|" + "---|" * len(cols))
        lines += ["| " + " | ".join(str(r.get(c, "")) for c in cols) + " |" for r in rows]
    (OUT / "ednet_summary.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    for name, rows in (("ednet_next_answer.csv", rows_a), ("ednet_next_block.csv", rows_b), ("ednet_paired.csv", rows_p)):
        with open(OUT / name, "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=list(dict.fromkeys(c for r in rows for c in r)), restval="")
            w.writeheader()
            w.writerows(rows)
    print("\n".join(lines))


if __name__ == "__main__":
    main()
