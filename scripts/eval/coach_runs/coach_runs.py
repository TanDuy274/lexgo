"""
Lưu các lượt chạy thật của AI Coach làm minh chứng: câu hỏi, từng bước agent làm (công cụ, tham số, tóm tắt,
thời gian, thời điểm bước xuất hiện), câu trả lời, thẻ hành động, model đã trả lời, có rơi vào dự phòng không.

Chạy đúng luồng người dùng: đăng nhập qua gateway bằng tài khoản học viên, `POST /coach/runs` rồi thăm dò
`GET /coach/runs/{id}` như trang Coach. Mỗi câu hỏi tốn vài lượt LLM (tối đa 5), nên nên chạy khi Gemini còn lượt.
Lưu ý: mỗi thẻ hành động được ghi vào `recommendation_logs` như gợi ý thật (dòng chạy thử).

    python scripts/eval/coach_runs/coach_runs.py                 # tài khoản Lan, 5 câu mặc định
    LEARNER=minh@sim.lexgo.local python scripts/eval/coach_runs/coach_runs.py
    python scripts/eval/coach_runs/coach_runs.py --only 1,3      # chỉ chạy câu 1 và 3

Ghi `output/coach_runs_<thời điểm>.json` (đầy đủ) và `.md` (bản đọc).
"""
import argparse
import http.cookiejar
import json
import os
import re
import time
import urllib.request
from pathlib import Path

BASE = os.environ.get("BASE_URL", "http://localhost") + "/api"
LEARNER = os.environ.get("LEARNER", "lan@sim.lexgo.local")
PASSWORD = os.environ.get("LEARNER_PASSWORD", "Sim@123456")
OUT = Path(__file__).resolve().parent / "output"
POLL = 0.8
# Groq dự phòng giới hạn 8.000 token/phút: nghỉ giữa các câu để không rơi vào câu trả lời dự phòng
PAUSE = float(os.environ.get("PAUSE", "20"))

# (mã, mô tả, body gửi Coach — "ATTEMPT" được thay bằng mã bài gần nhất, kỳ vọng để chấm tự động)
# Kỳ vọng: tools = phải gọi ít nhất một tool trong mỗi nhóm; words = số từ tối đa; action = chữ phải có trong nhãn
# một thẻ hành động (khớp chủ đề đang nói), "PATH_TASK" = chủ đề nhiệm vụ đang làm của lộ trình;
# mistakes_arg = get_recent_mistakes phải lọc theo tham số này.
CASES = [
    ("hoc_gi", "Hỏi việc nên học hôm nay (kỳ vọng: lộ trình → câu sai của chủ đề → kho tri thức)",
     {"messages": [{"role": "user", "content": "Hôm nay tôi nên học gì?"}]},
     {"tools": [["get_learning_path"]], "words": 150, "action": "PATH_TASK"}),
    ("kieu_loi", "Hỏi kiểu lỗi hay mắc (kỳ vọng: kiểu lỗi → câu sai làm ví dụ)",
     {"messages": [{"role": "user", "content": "Tôi hay mắc kiểu lỗi nào?"}]},
     {"tools": [["get_error_profile"], ["get_recent_mistakes"]], "words": 150}),
    ("bai_gan_nhat", "Hỏi về một bài cụ thể, như nút “Hỏi Coach về bài này” (kỳ vọng: báo cáo bài → đào vào chủ đề yếu)",
     {"messages": [{"role": "user", "content": "Phân tích giúp tôi bài này"}], "context": {"attempt_id": "ATTEMPT"}},
     {"tools": [["get_attempt_report"]], "words": 150}),
    ("ngay_thi", "Hỏi kế hoạch thi (kỳ vọng: dự đoán + tốc độ tiến bộ thật, nói rõ là ngoại suy)",
     {"messages": [{"role": "user", "content": "Với mục tiêu 900+ thì tôi nên thi khi nào?"}]},
     {"tools": [["get_score_prediction"]], "words": 150}),
    ("dang_cau", "Hỏi về một dạng câu nghe (kỳ vọng: câu sai đúng dạng câu đó → kho tri thức; nút luyện đúng dạng câu)",
     {"messages": [{"role": "user", "content": "Vì sao tôi hay sai câu có graphic?"}]},
     {"tools": [["get_recent_mistakes"], ["search_study_tips"]], "words": 220, "action": "graphic",
      "mistakes_arg": "format_id"}),
    ("tu_vung", "Hỏi về từ vựng (kỳ vọng: tình trạng học từ, từ đến hạn; nút mở ôn từ)",
     {"messages": [{"role": "user", "content": "Hôm nay tôi nên ôn từ vựng nào?"}]},
     {"tools": [["get_vocabulary_status"]], "words": 150, "action": "từ"}),
    ("ban_tin", "Bản tin hôm nay (kỳ vọng: 3 dòng, phần “kể từ lần trước” đúng ngày)",
     {"brief": True, "context": {"last_seen": "2026-09-25T00:00:00Z"}},
     {"tools": [["get_learning_path"]], "words": 90}),
]
MAX_STEPS = 4
# Cùng ngưỡng với hậu kiểm của Coach (app/services/coach_loop.py: needs_rewrite): vượt quá 15% mới tính là dài
WORD_SLACK = 1.15
SCORE_KEYS = ["steps_ok", "tools_ok", "words_ok", "format_ok", "action_ok", "mistakes_arg_ok", "not_fallback"]


def words(text: str) -> int:
    return len(re.findall(r"\w+", text))


def score(run: dict, expect: dict, path_task: str | None) -> dict:
    """Chấm tự động một lượt: mỗi tiêu chí True / False, None = không áp dụng cho câu này."""
    tools = [s["tool"] for s in run["steps"]]
    labels = " | ".join(a["label"] for a in run["actions"]).lower()
    want = expect.get("action")
    if want == "PATH_TASK":
        want = path_task
    arg = expect.get("mistakes_arg")
    mistakes = [s for s in run["steps"] if s["tool"] == "get_recent_mistakes"]
    reply = run["reply"]
    return {
        "steps": len(tools),
        "steps_ok": len(tools) <= MAX_STEPS,
        "tools_ok": all(any(t in tools for t in group) for group in expect.get("tools", [])),
        "words": words(reply),
        "words_ok": words(reply) <= expect.get("words", 150) * WORD_SLACK,
        "format_ok": not re.search(r"^\s*(#|\|.*\|)", reply, re.M),
        "action_ok": None if not want else want.lower() in labels,
        "mistakes_arg_ok": None if not arg else any(arg in (s.get("args") or {}) for s in mistakes),
        "not_fallback": not run["fallback"],
    }


def current_task_name() -> str | None:
    """Chủ đề của nhiệm vụ đang làm (để chấm thẻ hành động của câu "hôm nay học gì")."""
    path = api("GET", "/practice-svc/learning-paths/current") or {}
    stage = next((m for m in path.get("modules", []) if m["status"] == "in_progress"), None)
    task = next((t for t in (stage or {}).get("tasks", []) if t["status"] != "completed"), None)
    if not task:
        return None
    if task.get("dimensionType") == "part" and task.get("dimensionId"):
        return f"Part {task['dimensionId']}"
    return task.get("dimensionName")


opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))


def api(method: str, path: str, body=None):
    req = urllib.request.Request(BASE + path, method=method, headers={"Content-Type": "application/json"},
                                 data=json.dumps(body).encode() if body is not None else None)
    with opener.open(req, timeout=120) as r:
        return json.loads(r.read() or "null")


def latest_attempt_id() -> str | None:
    data = api("GET", "/practice-svc/attempts")
    items = data if isinstance(data, list) else data.get("data", [])
    items = sorted(items, key=lambda a: a.get("submittedAt") or "", reverse=True)
    return items[0]["id"] if items else None


def run_case(body: dict) -> dict:
    t0 = time.time()
    # save=False: lượt chạy thử không lưu thành cuộc trò chuyện của học viên
    run = api("POST", "/ai-svc/coach/runs", {**body, "fresh": True, "save": False})
    first_seen: dict[int, float] = {}  # bước thứ i xuất hiện lúc nào (giây kể từ khi gửi)
    while True:
        time.sleep(POLL)
        run = api("GET", f"/ai-svc/coach/runs/{run['id']}")
        for i, _ in enumerate(run["steps"]):
            first_seen.setdefault(i, round(time.time() - t0, 1))
        if run["status"] == "done":
            break
        if time.time() - t0 > 240:
            raise TimeoutError("Coach chạy quá 4 phút")
    res = run["result"]
    return {
        "total_seconds": round(time.time() - t0, 1),
        "model_used": res.get("model_used"),
        "fallback": res.get("fallback"),
        "steps": [{**s, "appeared_at_s": first_seen.get(i)} for i, s in enumerate(res["tool_trace"])],
        "reply": res["reply"],
        "actions": res["actions"],
    }


def to_md(meta: dict, runs: list[dict]) -> str:
    out = [f"# Các lượt chạy thật của AI Coach — {meta['time']}" + (f" ({meta['label']})" if meta.get("label") else ""), "",
           f"- Tài khoản: `{meta['learner']}` (học viên mô phỏng). Gọi qua gateway như trang Coach, bỏ qua cache (`fresh`).",
           f"- File đầy đủ: `{meta['json']}`.", ""]
    out += ["## Chấm tự động", "",
            "| Câu | Bước | Tool đúng | Số từ | Định dạng | Thẻ khớp chủ đề | Lọc câu sai đúng | Không dự phòng |",
            "|---|---|---|---|---|---|---|---|"]
    mark = lambda v: "—" if v is None else ("✅" if v else "❌")  # noqa: E731
    for r in runs:
        sc = r.get("score")
        if not sc:
            out.append(f"| {r['case']} | lỗi | | | | | | |")
            continue
        out.append(f"| {r['case']} | {sc['steps']} {mark(sc['steps_ok'])} | {mark(sc['tools_ok'])} | "
                   f"{sc['words']} {mark(sc['words_ok'])} | {mark(sc['format_ok'])} | {mark(sc['action_ok'])} | "
                   f"{mark(sc['mistakes_arg_ok'])} | {mark(sc['not_fallback'])} |")
    scored = [r["score"] for r in runs if r.get("score")]
    passed = sum(1 for sc in scored for k in SCORE_KEYS if sc[k] is True)
    total = sum(1 for sc in scored for k in SCORE_KEYS if sc[k] is not None)
    out += ["", f"Đạt **{passed}/{total}** tiêu chí.", ""]
    for r in runs:
        out += [f"## {r['case']}: {r['question']}", "", f"*{r['description']}*", ""]
        if "error" in r:
            out += [f"Lỗi: {r['error']}", ""]
            continue
        out += [f"- Thời gian: **{r['total_seconds']} giây** · model: `{r['model_used'] or 'không có (dự phòng)'}`"
                + (" · **câu trả lời dự phòng dựng từ số liệu**" if r["fallback"] else ""), "",
                "| # | Công cụ | Tham số | Kết quả tóm tắt | Thời gian công cụ | Hiện ra lúc |", "|---|---|---|---|---|---|"]
        for i, s in enumerate(r["steps"], 1):
            out.append(f"| {i} | `{s['tool']}` | `{json.dumps(s['args'], ensure_ascii=False)}` | {s.get('summary') or ''} | "
                       f"{s['duration_ms']} ms | {s.get('appeared_at_s', '')} s |")
        out += ["", "**Câu trả lời:**", "", *["> " + line for line in r["reply"].splitlines()], ""]
        if r["actions"]:
            out.append("**Thẻ hành động:** " + "; ".join(
                f"{a['label']} (`{a['type']}`, ghi gợi ý `{a.get('recommendation_id') or '—'}`)" for a in r["actions"]))
            out.append("")
    return "\n".join(out) + "\n"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", help="chỉ chạy các câu này (số thứ tự, vd 1,3)")
    ap.add_argument("--label", default="", help="nhãn của lần chạy (vd. truoc / sau) để so bảng chấm")
    ap.add_argument("--rescore", metavar="JSON", help="chấm lại một file kết quả cũ theo tiêu chí hiện tại (không gọi Coach)")
    args = ap.parse_args()
    if args.rescore:
        path = Path(args.rescore)
        data = json.loads(path.read_text(encoding="utf-8"))
        expects = {c[0]: c[3] for c in CASES}
        if "path_task" not in data["meta"]:  # file cũ chưa ghi nhiệm vụ đang làm → lấy nhiệm vụ hiện tại
            api("POST", "/auth/login", {"usernameOrEmail": LEARNER, "password": PASSWORD})
            data["meta"]["path_task"] = current_task_name()
        for r in data["runs"]:
            if "error" not in r and r["case"] in expects:
                r["score"] = score(r, expects[r["case"]], data["meta"].get("path_task"))
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        path.with_suffix(".md").write_text(to_md(data["meta"], data["runs"]), encoding="utf-8")
        print(f"Đã chấm lại {path} và .md")
        return
    pick = {int(x) for x in args.only.split(",")} if args.only else None

    api("POST", "/auth/login", {"usernameOrEmail": LEARNER, "password": PASSWORD})
    attempt = latest_attempt_id()
    path_task = current_task_name()
    OUT.mkdir(exist_ok=True)
    stamp = time.strftime("%Y%m%d_%H%M%S")
    runs = []
    for n, (case, desc, body, expect) in enumerate(CASES, 1):
        if pick and n not in pick:
            continue
        body = json.loads(json.dumps(body).replace('"ATTEMPT"', json.dumps(attempt)))
        question = "(bản tin hôm nay)" if body.get("brief") else body["messages"][-1]["content"]
        print(f"[{n}] {question} …", flush=True)
        entry = {"case": case, "description": desc, "question": question, "request": body}
        try:
            entry.update(run_case(body))
            entry["score"] = score(entry, expect, path_task)
            print(f"    {entry['total_seconds']}s · {entry['model_used']} · fallback={entry['fallback']} · "
                  + " → ".join(s["tool"] for s in entry["steps"]))
            print("    chấm:", {k: v for k, v in entry["score"].items() if v is not None})
        except Exception as e:  # ghi lại lỗi, chạy tiếp câu sau
            entry["error"] = str(e)
            print("    lỗi:", e)
        runs.append(entry)
        if n != len(CASES):
            time.sleep(PAUSE)

    meta = {"time": time.strftime("%d/%m/%Y %H:%M"), "learner": LEARNER, "json": f"coach_runs_{stamp}.json",
            "label": args.label, "path_task": path_task}
    (OUT / meta["json"]).write_text(json.dumps({"meta": meta, "runs": runs}, ensure_ascii=False, indent=2), encoding="utf-8")
    (OUT / f"coach_runs_{stamp}.md").write_text(to_md(meta, runs), encoding="utf-8")
    print(f"Đã ghi {OUT / meta['json']} và .md")


if __name__ == "__main__":
    main()
