"""
Persona mô phỏng cho demo (docs/ban_giao_du_lieu_A_cho_B.md §3.3). DỮ LIỆU MÔ PHỎNG, không phải người học
thật: tên hiển thị là tên người Việt đầy đủ cho giống thật, nhưng email luôn là *@sim.lexgo.local (dấu hiệu nhận
biết duy nhất; báo cáo / slide phải ghi rõ là mô phỏng).

Hành vi theo người học thật trong 4 tuần gần đây:
- lịch không đều: có tuần nghỉ, học sáng sớm / giờ trưa / tối / đêm theo thói quen từng người (giờ Việt Nam);
- thi thử đầu kỳ bằng Lexgo Test 1, cuối kỳ bằng đề KHÁC (Test 2 / Test 3); Lexgo Mini 2 là bài chẩn đoán;
- luyện bằng các đề luyện đang xuất bản (không dùng Mini Nghe / Đọc 2 vì trùng câu với đề luyện Part);
- có người bỏ dở: nộp bài khi mới làm một phần, rồi bỏ học giữa chừng.

Đáp án sinh theo mô hình 3PL giống analytics-svc:
    P(đúng) = c + (1 − c)·σ(θ_true − b_true)
- θ_true theo Part + lệch theo chủ đề ngữ pháp, tăng dần theo thời gian (tốc độ tiến bộ của persona);
- b_true = b khởi tạo theo độ khó của câu (dễ −1, vừa 0, khó 1) + nhiễu N(0, 0.3) cố định theo mã câu;
- thời gian làm mỗi câu theo log-normal quanh mốc của Part, nhân hệ số tốc độ của persona;
- "đoán" (Hùng): trả lời rất nhanh và chọn ngẫu nhiên.

Bài được nộp qua API thật (POST /practice-svc/attempts/submit với submittedAt lùi ngày), nên chấm điểm,
lưu attempt và event attempt.submitted đều đi đúng luồng của practice-svc → analytics-svc.
Cuối cùng gọi POST /admin/recompute của analytics-svc để tính lại theo đúng thứ tự thời gian, rồi đặt mục tiêu
thi cho từng persona (→ ai-svc lập lộ trình thích ứng).

Chỉ dùng thư viện chuẩn Python. Chạy trên máy host khi stack đang chạy (docker compose up):
    python3 scripts/seed_personas/seed_personas.py              # tạo persona + nộp bài + recompute + mục tiêu
    python3 scripts/seed_personas/seed_personas.py --dry-run    # chỉ mô phỏng, in thống kê, ghi theta_true.json
    python3 scripts/seed_personas/seed_personas.py --goals-only # chỉ đặt mục tiêu → lộ trình thích ứng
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
VN = timezone(timedelta(hours=7))  # giờ học trong lịch là giờ Việt Nam

# Mốc thời gian (giây/câu) của một người bình thường, theo Part
BASE_SECONDS = {1: 7, 2: 7, 3: 18, 4: 18, 5: 25, 6: 28, 7: 40}
INIT_B = {"easy": -1.0, "medium": 0.0, "hard": 1.0}

T1, T2, T3, MINI = "Lexgo Test 1", "Lexgo Test 2", "Lexgo Test 3", "Lexgo Mini 2"
P1 = "Luyện Part 1 · Mô tả tranh"
P2, P2B = "Luyện Part 2 · Hỏi – đáp", "Luyện Part 2 · Hỏi – đáp · Bộ 2"
P3, P3B = "Luyện Part 3 · Hội thoại", "Luyện Part 3 · Hội thoại · Bộ 2"
P4, P4B = "Luyện Part 4 · Bài nói ngắn", "Luyện Part 4 · Bài nói ngắn · Bộ 2"
P5 = "Luyện Part 5 · Hoàn thành câu · Bộ {}".format
P6, P7 = "Luyện Part 6 · Hoàn thành đoạn văn", "Luyện Part 7 · Đọc hiểu"

# ─── Persona ─────────────────────────────────────────────────
# theta: θ theo Part lúc bắt đầu; grammar: lệch θ theo mã chủ đề ngữ pháp; growth: θ tăng thêm sau 28 ngày
# (theo Part, "*" = mọi Part); speed: hệ số thời gian; spread: σ log-normal; guess: tỉ lệ câu đoán nhanh.
# joined: ngày tạo tài khoản (ngày thứ mấy trong 4 tuần, âm = trước đó).
# schedule: (ngày thứ mấy, giờ nộp "HH:MM" giờ VN, tên đề, mode[, tỉ lệ câu đã làm khi nộp sớm])
#   Ngày 0 là Chủ nhật khi chạy mặc định (4 tuần trước hôm nay, 04/10/2026).
# goal: mục tiêu đặt sau khi có dữ liệu (docs/ke_hoach_hoan_thien_B.md, mục D) → lộ trình thích ứng; cao hơn
#   điểm thi thử gần nhất của persona (Lan ~700, Minh ~880, An ~780).
PERSONAS = [
    {
        "key": "lan", "name": "Nguyễn Thị Lan", "note": "Nhân viên văn phòng, yếu Part 5 / từ loại, tiến bộ nhanh",
        "theta": {1: -0.1, 2: -0.2, 3: -0.3, 4: -0.4, 5: -1.5, 6: -0.9, 7: -0.8},
        "grammar": {"part-of-speech": -1.0},
        "growth": {"*": 0.8, 5: 2.0, 6: 1.3},
        "speed": 1.0, "spread": 0.35, "guess": 0.03, "joined": -2,
        # Tối sau giờ làm, đôi khi giờ nghỉ trưa; nghỉ hẳn ngày 6–9 (bận việc)
        "schedule": [
            (0, "20:30", T1, "exam"), (2, "21:10", MINI, "exam"),
            (4, "12:20", P5(1), "practice"), (5, "21:05", P5(2), "practice"),
            (10, "20:40", P6, "practice"), (11, "12:25", P5(3), "practice"),
            (13, "21:30", P5(4), "practice"), (16, "20:15", P7, "practice"),
            (18, "12:10", P5(5), "practice"), (19, "22:05", P5(6), "practice"),
            (23, "20:30", P5(1), "practice"),  # làm lại bộ đầu tiên
            (27, "08:30", T2, "exam"),
        ],
        "goal": {"targetScore": 750, "dailyMinutes": 30, "studyDays": ["T2", "T3", "T4", "T5", "T6"]},
    },
    {
        "key": "minh", "name": "Trần Quang Minh", "note": "Sinh viên năm cuối, giỏi nhưng Part 7 chậm",
        "theta": {1: 1.3, 2: 1.2, 3: 1.2, 4: 1.1, 5: 1.3, 6: 1.1, 7: 0.9},
        "grammar": {},
        "growth": {"*": 0.2},
        "speed": 1.0, "spread": 0.3, "guess": 0.0, "joined": -1,
        # Part 7: chậm hơn 1,5 lần và dao động mạnh → nhiều câu "đúng nhưng chậm"
        "part_speed": {7: 1.5}, "part_spread": {7: 0.8},
        # Sáng sớm trước giờ học, cuối tuần học buổi sáng
        "schedule": [
            (0, "09:20", T1, "exam"), (3, "06:40", P7, "practice"),
            (6, "10:15", MINI, "exam"), (8, "06:35", P6, "practice"),
            (9, "06:50", P5(2), "practice"), (14, "09:40", P3B, "practice"),
            (15, "06:30", P4B, "practice"), (17, "06:45", P7, "practice"),
            (20, "10:00", P2B, "practice"), (27, "09:00", T3, "exam"),
        ],
        "goal": {"targetScore": 900, "dailyMinutes": 45, "studyDays": ["T2", "T4", "T6", "T7", "CN"]},
    },
    {
        "key": "hung", "name": "Lê Văn Hùng", "note": "Làm rất nhanh, hay đoán, bỏ dở giữa chừng",
        "theta": {1: 0.5, 2: 0.4, 3: 0.3, 4: 0.2, 5: 0.3, 6: 0.2, 7: 0.1},
        "grammar": {},
        "growth": {"*": 0.1},
        "speed": 0.6, "spread": 0.4, "guess": 0.3, "joined": 0,
        # Học khuya; Test 1 và một bài luyện nộp khi mới làm một phần; từ ngày 16 không quay lại
        "schedule": [
            (1, "23:05", T1, "exam", 0.6), (2, "22:40", P2, "practice"),
            (3, "23:20", P5(3), "practice"), (8, "22:50", MINI, "exam"),
            (9, "23:35", P2B, "practice", 0.6), (15, "22:45", P3, "practice"),
        ],
        "goal": {"targetScore": 600, "dailyMinutes": 15, "studyDays": ["T3", "T5", "T7"]},
    },
    {
        "key": "an", "name": "Phạm Hoài An", "note": "Học đều nhưng điểm chững lại quanh 750",
        "theta": {1: 0.6, 2: 0.5, 3: 0.5, 4: 0.4, 5: 0.5, 6: 0.4, 7: 0.4},
        "grammar": {},
        "growth": {"*": 0.0},
        "speed": 1.0, "spread": 0.35, "guess": 0.03, "joined": 1,
        # Làm bài chẩn đoán trước rồi mới thi thử; giờ trưa ngày thường, thi thử chiều thứ Bảy
        "schedule": [
            (2, "12:15", MINI, "exam"), (6, "14:30", T1, "exam"),
            (8, "12:30", P7, "practice"), (9, "12:20", P3, "practice"),
            (12, "21:00", P4, "practice"), (15, "12:15", P5(4), "practice"),
            (17, "12:40", P6, "practice"), (20, "21:15", P2B, "practice"),
            (24, "12:05", P5(5), "practice"), (27, "14:00", T2, "exam"),
        ],
        "goal": {"targetScore": 850, "dailyMinutes": 30, "studyDays": ["T2", "T3", "T4", "T5", "T6", "T7"]},
    },
    {
        "key": "mai", "name": "Đỗ Ngọc Mai", "note": "Người mới, ít dữ liệu (< 30 câu), chưa làm bài chẩn đoán",
        "theta": {1: -1.3, 2: -1.4, 3: -1.5, 4: -1.6, 5: -1.4, 6: -1.5, 7: -1.7},
        "grammar": {},
        "growth": {"*": 0.0},
        "speed": 1.2, "spread": 0.4, "guess": 0.05, "joined": 23,
        "schedule": [
            (24, "19:30", P1, "practice"), (25, "07:10", P2, "practice", 0.67),
            (26, "19:45", P6, "practice"),
        ],
        "goal": {"targetScore": 500, "dailyMinutes": 15, "studyDays": ["T2", "T3", "T4", "T5", "T6"]},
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
    # Cùng giá trị mặc định với docker-compose.yml khi .env không đặt INTERNAL_SECRET
    return os.getenv("INTERNAL_SECRET", "lexgo-internal-secret-2026")


def psql(sql: str):
    subprocess.run(
        ["docker", "compose", "exec", "-T", "postgres", "sh", "-c",
         'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -q -v ON_ERROR_STOP=1'],
        input=sql.encode(), cwd=ROOT, check=True, capture_output=True)


def activate(email: str):
    """Tài khoản mới phải xác minh email (token chỉ in ra log user-svc). Tài khoản mô phỏng không có
    hộp thư → kích hoạt thẳng trong DB, chỉ cho email *@sim.lexgo.local."""
    assert email.endswith("@sim.lexgo.local")
    psql(f"UPDATE user_svc.users SET status = 'active' WHERE email = '{email}' AND status = 'pending_verify'")


def sync_profile(p: dict, start: datetime):
    """Tên hiển thị + ngày tạo tài khoản khớp lịch học (user-svc chưa có API sửa hồ sơ; tài khoản tạo lúc chạy
    script thì ngày tạo sẽ sau các bài nộp lùi ngày). Chỉ đụng tài khoản *@sim.lexgo.local."""
    email = f"{p['key']}@sim.lexgo.local"
    joined = (start + timedelta(days=p["joined"], hours=19, minutes=45)).astimezone(timezone.utc)
    stamp = joined.strftime("%Y-%m-%d %H:%M:%S")
    psql(f"UPDATE user_svc.users SET full_name = '{p['name']}', created_at = '{stamp}', updated_at = '{stamp}' "
         f"WHERE email = '{email}'")


def login(p: dict) -> Client:
    c = Client()
    email = f"{p['key']}@sim.lexgo.local"
    status, _ = c.call("POST", f"{API}/auth/login", {"usernameOrEmail": email, "password": PASSWORD})
    if status in (200, 201):
        return c
    status, res = c.call("POST", f"{API}/auth/register", {
        "fullName": p["name"], "username": f"sim_{p['key']}", "email": email,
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
    # 0 giờ (giờ VN) của ngày đầu tiên trong 4 tuần
    start = (datetime.fromisoformat(args.start).replace(tzinfo=VN) if args.start
             else datetime.now(VN).replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=28))

    # Đề + câu hỏi (đề published đọc công khai)
    reader = Client()
    status, tests = reader.call("GET", f"{API}/content-svc/tests?limit=100")
    tests_by_title = {t["title"]: t for t in (tests or {}).get("data", []) if t.get("status", "published") == "published"}
    detail: dict[str, list[dict]] = {}

    def questions_of(title: str) -> tuple[str, list[dict]]:
        t = tests_by_title.get(title)
        if not t:
            sys.exit(f"Không thấy đề '{title}'. Chạy seed:content trước (xem README).")
        if t["id"] not in detail:
            _, d = reader.call("GET", f"{API}/content-svc/tests/{t['id']}")
            detail[t["id"]] = d["questions"]
        return t["id"], detail[t["id"]]

    all_q = {q["id"]: q for title in {s[2] for p in PERSONAS for s in p["schedule"]}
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
            sync_profile(p, start)
            _, existing = client.call("GET", f"{API}/practice-svc/attempts")
            items = existing if isinstance(existing, list) else (existing or {}).get("data", [])
            if items:
                print(f"- {p['name']}: đã có {len(items)} bài, bỏ qua")
                continue
        rows = []
        for n, (day, hhmm, title, mode, *rest) in enumerate(p["schedule"], 1):
            test_id, qs = questions_of(title)
            # Nộp sớm / bỏ dở: chỉ làm phần đầu đề theo thứ tự (web-client chỉ gửi câu đã chọn đáp án)
            done = qs[:math.ceil(len(qs) * rest[0])] if rest else qs
            answers, correct = simulate(p, n, day, done, grammar_by_q)
            hour, minute = map(int, hhmm.split(":"))
            submitted_at = start + timedelta(days=day, hours=hour, minutes=minute)
            if submitted_at > datetime.now(VN):
                sys.exit(f"{p['name']} #{n}: giờ nộp {submitted_at:%d/%m %H:%M} ở tương lai, chọn --start sớm hơn")
            total_time = sum(a["timeSpent"] for a in answers)
            rows.append({"attempt": n, "day": day, "test": title, "mode": mode,
                         "submitted_at": submitted_at.isoformat(), "questions": len(qs), "answered": len(done),
                         "correct": correct,
                         "theta_true_by_part": {str(k): round(theta_at(p, k, [], day), 3) for k in range(1, 8)}})
            partial = f" (nộp sớm, làm {len(done)} câu)" if rest else ""
            print(f"  {p['name']} #{n} {submitted_at:%a %d/%m %H:%M} {title:<36} "
                  f"{correct:>3}/{len(qs):<3} đúng, {total_time // 60} phút{partial}")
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
GOAL_WEEKS = 6


def set_goals():
    target_date = (datetime.now(timezone.utc) + timedelta(weeks=GOAL_WEEKS)).date().isoformat()
    for p in PERSONAS:
        client = login(p)
        goal_cfg = p["goal"]
        target = goal_cfg["targetScore"]
        _, goal = client.call("GET", f"{API}/user-svc/exam-goals/1", ok=(200, 404))
        _, path = client.call("GET", f"{API}/practice-svc/learning-paths/current")
        if (isinstance(goal, dict) and str(goal.get("targetScore")) == str(target)
                and isinstance(path, dict) and path.get("planReason")):
            print(f"- {p['name']}: đã có mục tiêu {target} và lộ trình thích ứng, bỏ qua")
            continue
        before = path.get("id") if isinstance(path, dict) else None
        status, res = client.call("POST", f"{API}/user-svc/exam-goals", {
            "examId": 1, "targetScore": str(target), "targetDate": target_date,
            "dailyMinutes": goal_cfg["dailyMinutes"], "studyDays": goal_cfg["studyDays"],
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
