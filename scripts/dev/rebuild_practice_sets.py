"""Dựng lại đề luyện (trang Luyện tập) từ kho luyện (`questions.pool = 'practice'`), rồi lưu trữ đề luyện cũ
đang chứa câu của kho đề thi.

Quy tắc kho: apps/content-svc/src/modules/tests/question-pool.ts. Chạy SAU KHI admin đã duyệt câu AI (autofill
chỉ lấy câu đã duyệt). Chạy lại nhiều lần được: đề đã publish thì bỏ qua, đề nháp cùng tên thì soạn tiếp.

    python3 scripts/dev/rebuild_practice_sets.py            # thực hiện
    python3 scripts/dev/rebuild_practice_sets.py --dry-run  # chỉ in kế hoạch

Env: BASE_URL (mặc định http://localhost), ADMIN_USER / ADMIN_PASSWORD (mặc định tài khoản seed).
"""
import http.cookiejar
import json
import os
import sys
import urllib.error
import urllib.request

BASE = os.environ.get("BASE_URL", "http://localhost") + "/api"
DRY = "--dry-run" in sys.argv
MIN_QUESTIONS = 8  # bộ ít hơn thì bỏ, không publish

# (tên đề, loại, khung đề, tên đề cũ được thay). Kho thiếu câu thì bộ nhỏ lại; dưới MIN_QUESTIONS thì bỏ.
P5_OLD = "Luyện Part 5 · Hoàn thành câu"
PART_SETS = [
    ("Luyện Part 2 · Hỏi – đáp", "part_practice", {"P2": {"questions": 12}}, "Luyện Part 2 · Hỏi – đáp"),
    ("Luyện Part 3 · Hội thoại", "part_practice", {"P3": {"groups": 4}}, "Luyện Part 3 · Hội thoại"),
    ("Luyện Part 4 · Bài nói ngắn", "part_practice", {"P4": {"groups": 4}}, "Luyện Part 4 · Bài nói ngắn"),
    *[(f"{P5_OLD} · Bộ {i}", "part_practice", {"P5": {"questions": 25}}, P5_OLD) for i in range(1, 6)],
    ("Luyện Part 6 · Hoàn thành đoạn văn", "part_practice", {"P6": {"groups": 3}}, "Luyện Part 6 · Hoàn thành đoạn văn"),
    ("Luyện Part 7 · Đọc hiểu", "part_practice", {"P7": {"groups": 4}}, "Luyện Part 7 · Đọc hiểu"),
    ("Mini Listening 2", "mini_test", {"P2": {"questions": 10}, "P3": {"groups": 3}, "P4": {"groups": 3}}, "Mini Listening 1"),
    ("Mini Reading 2", "mini_test", {"P5": {"questions": 15}, "P6": {"groups": 2}, "P7": {"groups": 3}}, "Mini Reading 1"),
]
LEAK_MARK = "thuộc kho đề thi. Đề luyện"  # poolConflictMessage (content-svc tests/question-pool.ts)

jar = http.cookiejar.CookieJar()
opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))


def api(method, path, body=None):
    req = urllib.request.Request(
        BASE + path,
        data=json.dumps(body).encode() if body is not None else None,
        headers={"Content-Type": "application/json"},
        method=method,
    )
    try:
        with opener.open(req, timeout=60) as r:
            raw = r.read()
            return r.status, json.loads(raw) if raw else None
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            return e.code, json.loads(raw)
        except ValueError:
            return e.code, raw.decode(errors="replace")


def is_measurement(t):
    return t["type"] == "full_test" or (t["type"] == "mini_test" and t.get("skill") == "mixed")


def main():
    status, _ = api("POST", "/auth/login", {
        "usernameOrEmail": os.environ.get("ADMIN_USER", "admin@example.com"),
        "password": os.environ.get("ADMIN_PASSWORD", "password123"),
    })
    if status >= 300:
        sys.exit(f"Đăng nhập admin thất bại (HTTP {status})")

    _, page = api("GET", "/content-svc/tests?limit=100")
    tests = page["data"]
    # Đề luyện đang publish mà dùng lại câu của đề đo → sẽ thay bằng đề mới cùng tên rồi lưu trữ
    leaky = {}
    for t in tests:
        if t["status"] == "published" and not is_measurement(t):
            _, b = api("GET", f"/content-svc/tests/{t['id']}/builder")
            leak = next((w for w in b.get("warnings", []) if LEAK_MARK in w), None)
            if leak:
                leaky[t["id"]] = (t["title"], leak)
    by_title = {t["title"]: t for t in tests if t["status"] != "archived" and t["id"] not in leaky}

    # 1. Dựng đề mới trước. Đề nháp cùng tên (lần chạy trước chưa publish được) thì dùng lại.
    replaced = set()  # tên đề cũ đã có đề thay thế được publish
    built = []
    for title, kind, parts, replaces in PART_SETS:
        existing = by_title.get(title)
        if existing and existing["status"] == "published":
            replaced.add(replaces)
            print(f"= {title}: đã publish, bỏ qua")
            continue
        if DRY:
            replaced.add(replaces)  # giả định publish được
            print(f"+ {title}: sẽ {'soạn tiếp nháp' if existing else 'tạo'} {kind} {parts}")
            continue
        if existing:
            tid = existing["id"]
            api("PATCH", f"/content-svc/tests/{tid}", {"blueprint": {"parts": parts}})
        else:
            _, test = api("POST", "/content-svc/tests", {
                "title": title, "examId": 1, "type": kind, "difficulty": "medium", "blueprint": {"parts": parts},
            })
            tid = test["id"]
        _, fill = api("POST", f"/content-svc/tests/{tid}/autofill")
        total = sum(p["current"]["questions"] for p in fill["parts"])
        if total < MIN_QUESTIONS:
            api("DELETE", f"/content-svc/tests/{tid}")
            print(f"- {title}: kho luyện chỉ còn {total} câu phù hợp, bỏ")
            continue
        # Kho thiếu so với khung → khung theo số thực có (builder báo current của từng Part)
        actual = {
            p["code"]: ({"groups": p["current"]["groups"]} if p["unit"] == "group"
                        else {"questions": p["current"]["questions"]})
            for p in fill["parts"] if p["current"]["questions"] > 0
        }
        if actual != parts:
            api("PATCH", f"/content-svc/tests/{tid}", {"blueprint": {"parts": actual}})
        status, res = api("PATCH", f"/content-svc/tests/{tid}/status", {"status": "published"})
        if status >= 300:
            print(f"! {title}: {total} câu nhưng chưa publish được (để nháp, sửa rồi chạy lại):")
            for i in (res.get("issues") if isinstance(res, dict) else None) or [res]:
                print(f"    - {i}")
            continue
        replaced.add(replaces)
        built.append(title)
        print(f"+ {title}: {total} câu, đã publish")

    # 2. Lưu trữ đề luyện cũ dùng lại câu của đề đo — chỉ khi đã có đề thay thế, hoặc không có đề nào
    #    thay được (Part 1: kho luyện chưa có câu), để trang Luyện tập không bị trống một Part.
    replaceable = {r for *_, r in PART_SETS}
    for tid, (title, leak) in leaky.items():
        if title in replaceable and title not in replaced:
            print(f"? {title}: giữ lại tới khi đề thay thế publish được ({leak})")
            continue
        if DRY:
            print(f"~ {title}: sẽ lưu trữ ({leak})")
            continue
        status, _ = api("PATCH", f"/content-svc/tests/{tid}/status", {"status": "archived"})
        print(f"~ {title}: {'đã lưu trữ' if status < 300 else f'lưu trữ lỗi HTTP {status}'} ({leak})")

    print(f"\nXong: publish {len(built)} đề mới.")


if __name__ == "__main__":
    main()
