"""
Persona mô phỏng cho demo analytics (docs/ke_hoach_demo_giua_ky.md §7). DỮ LIỆU MÔ PHỎNG, không phải
người học thật: email *@sim.lexgo.local, tên có hậu tố "(mô phỏng)".

Mỗi persona làm 2–8 bài trong 4 tuần gần đây. Đáp án sinh theo mô hình 3PL giống analytics-svc:
    P(đúng) = c + (1 − c)·σ(θ_true − b_true)
- θ_true theo Part + lệch theo chủ đề ngữ pháp, tăng dần theo thời gian (tốc độ tiến bộ của persona);
- b_true = b khởi tạo theo độ khó của câu (dễ −1, vừa 0, khó 1) + nhiễu N(0, 0.3) cố định theo mã câu;
- thời gian làm mỗi câu theo log-normal quanh mốc của Part, nhân hệ số tốc độ của persona;
- "đoán" (Hùng): trả lời rất nhanh và chọn ngẫu nhiên.

Bài được nộp qua API thật (POST /practice-svc/attempts/submit với submittedAt lùi ngày), nên chấm điểm,
lưu attempt và event attempt.submitted đều đi đúng luồng của practice-svc → analytics-svc.
Cuối cùng gọi POST /admin/recompute của analytics-svc để tính lại theo đúng thứ tự thời gian.

Chỉ dùng thư viện chuẩn Python. Chạy trên máy host khi stack đang chạy (docker compose up):
    python scripts/seed_personas/seed_personas.py              # tạo persona + nộp bài + recompute + mục tiêu
    python scripts/seed_personas/seed_personas.py --dry-run    # chỉ mô phỏng, in thống kê, ghi theta_true.json
    python scripts/seed_personas/seed_personas.py --goals-only # chỉ đặt mục tiêu → lộ trình thích ứng
Persona đã có bài làm thì bỏ qua (chạy lại an toàn). Làm lại từ đầu: chạy scripts/dev/reset-learner-data.sql.

Kết quả: scripts/seed_personas/out/theta_true.json (θ_true theo Part tại mỗi lần làm bài, b_true theo
mã câu) cho đánh giá E1.
"""
import argparse
import http.cookiejar
import json
import math
import os
import random
import subprocess
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
API = os.getenv("LEXGO_API", "http://localhost/api")
INTERNAL = os.getenv("LEXGO_INTERNAL", "http://localhost:8000")  # Traefik entrypoint nội bộ
PASSWORD = "Sim@123456"
OUT = os.path.join(os.path.dirname(__file__), "out", "theta_true.json")

# Mốc thời gian (giây/câu) của một người bình thường, theo Part
BASE_SECONDS = {1: 7, 2: 7, 3: 18, 4: 18, 5: 25, 6: 28, 7: 40}
INIT_B = {"easy": -1.0, "medium": 0.0, "hard": 1.0}

# ─── Persona ─────────────────────────────────────────────────
# theta: θ theo Part lúc bắt đầu; grammar: lệch θ theo mã chủ đề ngữ pháp; growth: θ tăng thêm sau 28 ngày
# (theo Part, "*" = mọi Part); speed: hệ số thời gian; spread: σ log-normal; guess: tỉ lệ câu đoán nhanh.
# schedule: (ngày thứ mấy trong 4 tuần, tên đề, mode)
PERSONAS = [
    {
        "key": "lan", "name": "Lan", "note": "Yếu Part 5 / từ loại, tiến bộ nhanh",
        "theta": {1: -0.1, 2: -0.2, 3: -0.3, 4: -0.4, 5: -1.5, 6: -0.9, 7: -0.8},
        "grammar": {"part-of-speech": -1.0},
        "growth": {"*": 0.8, 5: 2.0, 6: 1.3},
        "speed": 1.0, "spread": 0.35, "guess": 0.03,
        "schedule": [
            (0, "Lexgo Test 1", "exam"), (3, "Luyện Part 5 · Hoàn thành câu", "practice"),
            (7, "Mini Reading 1", "practice"), (10, "Luyện Part 5 · Hoàn thành câu", "practice"),
            (14, "Lexgo Mini 1", "practice"), (18, "Luyện Part 6 · Hoàn thành đoạn văn", "practice"),
            (22, "Mini Reading 1", "practice"), (27, "Lexgo Test 1", "exam"),
        ],
    },
    {
        "key": "minh", "name": "Minh", "note": "Giỏi nhưng Part 7 chậm",
        "theta": {1: 1.3, 2: 1.2, 3: 1.2, 4: 1.1, 5: 1.3, 6: 1.1, 7: 0.9},
        "grammar": {},
        "growth": {"*": 0.2},
        "speed": 1.0, "spread": 0.3, "guess": 0.0,
        # Part 7: chậm hơn 1,5 lần và dao động mạnh → nhiều câu "đúng nhưng chậm"
        "part_speed": {7: 1.5}, "part_spread": {7: 0.8},
        "schedule": [
            (1, "Lexgo Test 1", "exam"), (5, "Luyện Part 7 · Đọc hiểu", "practice"),
            (9, "Mini Reading 1", "practice"), (13, "Luyện Part 7 · Đọc hiểu", "practice"),
            (17, "Lexgo Mini 1", "practice"), (21, "Luyện Part 7 · Đọc hiểu", "practice"),
            (26, "Lexgo Test 1", "exam"),
        ],
    },
    {
        "key": "hung", "name": "Hùng", "note": "Làm rất nhanh, hay đoán",
        "theta": {1: 0.5, 2: 0.4, 3: 0.3, 4: 0.2, 5: 0.3, 6: 0.2, 7: 0.1},
        "grammar": {},
        "growth": {"*": 0.1},
        "speed": 0.6, "spread": 0.4, "guess": 0.3,
        "schedule": [
            (2, "Lexgo Test 1", "exam"), (6, "Lexgo Mini 1", "practice"),
            (9, "Mini Listening 1", "practice"), (12, "Luyện Part 2 · Hỏi – đáp", "practice"),
            (16, "Mini Reading 1", "practice"), (20, "Luyện Part 5 · Hoàn thành câu", "practice"),
            (25, "Lexgo Test 1", "exam"),
        ],
    },
    {
        "key": "an", "name": "An", "note": "Chững lại",
        "theta": {1: 1.1, 2: 1.0, 3: 1.0, 4: 0.9, 5: 1.0, 6: 0.9, 7: 0.9},
        "grammar": {},
        "growth": {"*": 0.0},
        "speed": 1.0, "spread": 0.35, "guess": 0.03,
        "schedule": [
            (1, "Lexgo Test 1", "exam"), (5, "Lexgo Mini 1", "practice"),
            (8, "Luyện Part 7 · Đọc hiểu", "practice"), (12, "Mini Reading 1", "practice"),
            (16, "Mini Listening 1", "practice"), (20, "Luyện Part 5 · Hoàn thành câu", "practice"),
            (26, "Lexgo Test 1", "exam"),
        ],
    },
    {
        "key": "mai", "name": "Mai", "note": "Người mới, ít dữ liệu (< 30 câu)",
        "theta": {1: -1.3, 2: -1.4, 3: -1.5, 4: -1.6, 5: -1.4, 6: -1.5, 7: -1.7},
        "grammar": {},
        "growth": {"*": 0.0},
        "speed": 1.2, "spread": 0.4, "guess": 0.05,
        "schedule": [
            (24, "Luyện Part 1 · Mô tả tranh", "practice"),
            (26, "Luyện Part 6 · Hoàn thành đoạn văn", "practice"),
        ],
    },
]


# ─── HTTP (stdlib) ───────────────────────────────────────────
class Client:
    def __init__(self):
        self.jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))

    def call(self, method: str, url: str, body=None, headers=None, ok=(200, 201, 202)):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(url, data=data, method=method)
        req.add_header("Content-Type", "application/json")
        for k, v in (headers or {}).items():
            req.add_header(k, v)
        try:
            with self.opener.open(req, timeout=120) as r:
                raw = r.read()
                return r.status, (json.loads(raw) if raw else None)
        except urllib.error.HTTPError as e:
            raw = e.read()
            try:
                payload = json.loads(raw)
            except ValueError:
                payload = raw.decode(errors="replace")
            if e.code in ok:
                return e.code, payload
            return e.code, payload


def internal_secret() -> str:
    env = os.path.join(ROOT, ".env")
    if os.path.exists(env):
        for line in open(env, encoding="utf-8"):
            if line.startswith("INTERNAL_SECRET="):
                return line.split("=", 1)[1].strip().strip('"')
    return os.getenv("INTERNAL_SECRET", "change-me-in-env")


def activate(email: str):
    """Tài khoản mới phải xác minh email (token chỉ in ra log user-svc). Tài khoản mô phỏng không có
    hộp thư → kích hoạt thẳng trong DB, chỉ cho email *@sim.lexgo.local."""
    assert email.endswith("@sim.lexgo.local")
    sql = f"UPDATE user_svc.users SET status = 'active' WHERE email = '{email}' AND status = 'pending_verify'"
    subprocess.run(
        ["docker", "compose", "exec", "-T", "postgres", "sh", "-c",
         f'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -qc "{sql}"'],
        cwd=ROOT, check=True, capture_output=True)


def login(p: dict) -> Client:
    c = Client()
    email = f"{p['key']}@sim.lexgo.local"
    status, _ = c.call("POST", f"{API}/auth/login", {"usernameOrEmail": email, "password": PASSWORD})
    if status in (200, 201):
        return c
    status, res = c.call("POST", f"{API}/auth/register", {
        "fullName": f"{p['name']} (mô phỏng)", "username": f"sim_{p['key']}", "email": email,
        "password": PASSWORD, "confirmPassword": PASSWORD,
    })
    if status not in (200, 201) and not (status == 409 or "tồn tại" in json.dumps(res, ensure_ascii=False)):
        sys.exit(f"Không tạo được tài khoản {email}: {status} {res}")
    activate(email)
    status, res = c.call("POST", f"{API}/auth/login", {"usernameOrEmail": email, "password": PASSWORD})
    if status not in (200, 201):
        sys.exit(f"Không đăng nhập được {email}: {status} {res}")
    return c


# ─── Mô phỏng ────────────────────────────────────────────────
def sigmoid(x: float) -> float:
    return 1 / (1 + math.exp(-x))


def part_no(q: dict) -> int:
    return int(q["part"]["code"][1])


def theta_at(p: dict, part: int, grammar_codes: list[str], day: float) -> float:
    growth = p["growth"].get(part, p["growth"].get("*", 0.0))
    theta = p["theta"][part] + growth * min(day, 28) / 28
    for g in grammar_codes:
        offset = p["grammar"].get(g)
        if offset is not None:
            # điểm yếu theo chủ đề thu hẹp dần theo tiến bộ Part
            theta += offset * (1 - 0.5 * min(day, 28) / 28)
    return theta


def b_true(q: dict) -> float:
    rng = random.Random(f"b:{q['key']}")
    return INIT_B.get(q.get("difficulty") or "medium", 0.0) + rng.gauss(0, 0.3)


def simulate(p: dict, n_attempt: int, day: float, questions: list[dict], grammar_by_q: dict):
    rng = random.Random(f"{p['key']}:{n_attempt}")
    answers, correct_n = [], 0
    for q in questions:
        part = part_no(q)
        c = 0.33 if part == 2 else 0.25
        choices = sorted(q["choices"], key=lambda x: x["label"])
        right = next(ch for ch in choices if ch["isCorrect"])
        base = BASE_SECONDS[part] * p["speed"] * p.get("part_speed", {}).get(part, 1.0)
        spread = p.get("part_spread", {}).get(part, p["spread"])
        if rng.random() < p["guess"]:
            pick = rng.choice(choices)  # đoán: rất nhanh, chọn bừa
            seconds = base * 0.3 * math.exp(rng.gauss(0, 0.3))
        else:
            theta = theta_at(p, part, grammar_by_q.get(q["id"], []), day)
            prob = c + (1 - c) * sigmoid(theta - b_true(q))
            pick = right if rng.random() < prob else rng.choice([ch for ch in choices if ch is not right])
            seconds = base * math.exp(rng.gauss(0, spread))
        seconds = max(2, round(seconds))
        correct_n += pick is right
        answers.append({"questionId": q["id"], "selectedChoiceId": pick["id"],
                        "answerText": pick["label"], "timeSpent": seconds})
    return answers, correct_n


# ─── Chạy ────────────────────────────────────────────────────
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="Chỉ mô phỏng, không nộp bài")
    ap.add_argument("--start", help="Ngày bắt đầu 4 tuần (YYYY-MM-DD), mặc định 28 ngày trước")
    ap.add_argument("--goals-only", action="store_true",
                    help="Chỉ đặt mục tiêu + lập lộ trình cho persona đã có bài làm")
    args = ap.parse_args()
    if args.goals_only:
        set_goals()
        return

    secret = internal_secret()
    start = (datetime.fromisoformat(args.start).replace(tzinfo=timezone.utc) if args.start
             else datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=28))

    # Đề + câu hỏi (đề published đọc công khai)
    reader = Client()
    status, tests = reader.call("GET", f"{API}/content-svc/tests?limit=100")
    tests_by_title = {t["title"]: t for t in (tests or {}).get("data", [])}
    detail: dict[str, list[dict]] = {}

    def questions_of(title: str) -> tuple[str, list[dict]]:
        t = tests_by_title.get(title)
        if not t:
            sys.exit(f"Không thấy đề '{title}'. Chạy seed:content trước (xem README).")
        if t["id"] not in detail:
            _, d = reader.call("GET", f"{API}/content-svc/tests/{t['id']}")
            detail[t["id"]] = d["questions"]
        return t["id"], detail[t["id"]]

    all_q = {q["id"]: q for title in {s[1] for p in PERSONAS for s in p["schedule"]}
             for q in questions_of(title)[1]}
    # Đáp án đúng, chủ đề ngữ pháp, mã câu: lấy qua endpoint nội bộ của content-svc (khách không thấy
    # đáp án đúng ở API đề thi)
    _, topics = reader.call("GET", f"{API}/content-svc/taxonomy/grammar-topics")
    code_of = {t["id"]: t["code"] for t in topics}
    ids = list(all_q)
    grammar_by_q: dict[str, list[str]] = {}
    meta: dict[str, dict] = {}
    for i in range(0, len(ids), 100):
        status, rows = reader.call(
            "GET", f"{INTERNAL}/content-svc/questions/internal/for-tagging?ids={','.join(ids[i:i + 100])}",
            headers={"X-Internal-Secret": secret})
        if status != 200:
            sys.exit(f"Không đọc được câu hỏi qua endpoint nội bộ ({status}); kiểm tra INTERNAL_SECRET trong .env")
        for r in rows:
            grammar_by_q[r["id"]] = [code_of[g] for g in r["grammarTopicIds"] if g in code_of]
            meta[r["id"]] = {
                "right": {c["label"] for c in r["choices"] if c["isCorrect"]},
                # Mã hiển thị: câu lẻ P5-0003, câu trong nhóm P7-0012.2; khóa ổn định giữa các máy = id câu nguồn
                "code": f"{r['code']}.{r['groupOrder']}" if r.get("groupOrder") else r["code"],
                "key": r.get("sourceRef") or r["id"],
            }
    # Một câu nằm trong nhiều đề → gán cho mọi bản của nó
    for qs in detail.values():
        for q in qs:
            m = meta[q["id"]]
            q["code"], q["key"] = m["code"], m["key"]
            for ch in q["choices"]:
                ch["isCorrect"] = ch["label"] in m["right"]

    report = {"generated_at": datetime.now(timezone.utc).isoformat(), "start": start.date().isoformat(),
              "model": "P = c + (1-c)·sigmoid(theta_true - b_true)", "personas": {},
              "b_true": {q["code"]: round(b_true(q), 3) for q in all_q.values()}}
    submitted = 0
    for p in PERSONAS:
        client = None if args.dry_run else login(p)
        if client:
            _, existing = client.call("GET", f"{API}/practice-svc/attempts")
            items = existing if isinstance(existing, list) else (existing or {}).get("data", [])
            if items:
                print(f"- {p['name']}: đã có {len(items)} bài, bỏ qua")
                continue
        rows = []
        for n, (day, title, mode) in enumerate(p["schedule"], 1):
            test_id, qs = questions_of(title)
            answers, correct = simulate(p, n, day, qs, grammar_by_q)
            rng = random.Random(f"{p['key']}:time:{n}")
            submitted_at = start + timedelta(days=day, hours=rng.randint(19, 22), minutes=rng.randint(0, 59))
            total_time = sum(a["timeSpent"] for a in answers)
            rows.append({"attempt": n, "day": day, "test": title, "mode": mode,
                         "submitted_at": submitted_at.isoformat(), "questions": len(qs), "correct": correct,
                         "theta_true_by_part": {str(k): round(theta_at(p, k, [], day), 3) for k in range(1, 8)}})
            print(f"  {p['name']} #{n} ngày {day:>2} {title:<36} {correct:>3}/{len(qs):<3} đúng, {total_time // 60} phút")
            if client:
                status, res = client.call("POST", f"{API}/practice-svc/attempts/submit", {
                    "examId": test_id, "mode": mode, "scope": "full", "answers": answers,
                    "totalTimeSpent": total_time, "submittedAt": submitted_at.isoformat(),
                })
                if status not in (200, 201):
                    sys.exit(f"Nộp bài lỗi: {status} {res}")
                rows[-1]["attempt_id"] = res.get("attemptId")
                submitted += 1
        report["personas"][p["key"]] = {"name": p["name"], "email": f"{p['key']}@sim.lexgo.local",
                                        "note": p["note"], "attempts": rows}
        print(f"- {p['name']} ({p['note']}): {len(rows)} bài")

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=1)
    print(f"θ_true → {OUT}")

    if submitted:
        print("Chờ analytics-svc xử lý event…")
        time.sleep(10)
        status, res = Client().call("POST", f"{INTERNAL}/analytics-svc/admin/recompute", {},
                                    headers={"x-internal-secret": secret})
        print(f"Recompute: {status} {json.dumps(res, ensure_ascii=False)[:300]}")
    if not args.dry_run:
        set_goals()
        print(f"Đăng nhập xem thử: lan@sim.lexgo.local / {PASSWORD}")


# Mục tiêu thi của từng persona (docs/ke_hoach_hoan_thien_B.md, mục D): tạo mục tiêu → user-svc phát
# exam_goal.created → ai-svc lập lộ trình thích ứng từ mức thành thạo đã recompute.
GOALS = {"lan": 650, "minh": 850, "hung": 600, "an": 700, "mai": 500}
GOAL_WEEKS = 6
DAILY_MINUTES = 30


def set_goals():
    target_date = (datetime.now(timezone.utc) + timedelta(weeks=GOAL_WEEKS)).date().isoformat()
    for p in PERSONAS:
        client = login(p)
        target = GOALS[p["key"]]
        _, goal = client.call("GET", f"{API}/user-svc/exam-goals/1", ok=(200, 404))
        _, path = client.call("GET", f"{API}/practice-svc/learning-paths/current")
        if (isinstance(goal, dict) and str(goal.get("targetScore")) == str(target)
                and isinstance(path, dict) and path.get("planReason")):
            print(f"- {p['name']}: đã có mục tiêu {target} và lộ trình thích ứng, bỏ qua")
            continue
        before = path.get("id") if isinstance(path, dict) else None
        status, res = client.call("POST", f"{API}/user-svc/exam-goals", {
            "examId": 1, "targetScore": str(target), "targetDate": target_date, "dailyMinutes": DAILY_MINUTES,
            "studyDays": ["T2", "T3", "T4", "T5", "T6"],
        })
        if status not in (200, 201):
            sys.exit(f"Đặt mục tiêu cho {p['name']} lỗi: {status} {res}")
        # Lộ trình do ai-svc dựng nền (LLM đặt tên chặng tối đa ~20 giây)
        for _ in range(30):
            time.sleep(2)
            _, path = client.call("GET", f"{API}/practice-svc/learning-paths/current")
            if isinstance(path, dict) and path.get("id") != before:
                stages = ", ".join(m["title"] for m in path["modules"])
                print(f"- {p['name']}: mục tiêu {target} → lộ trình {len(path['modules'])} chặng ({stages})")
                break
        else:
            print(f"- {p['name']}: mục tiêu {target} đã lưu nhưng chưa thấy lộ trình mới (xem log ai-svc)")


if __name__ == "__main__":
    main()
