"""
Kiểm thử truy xuất kho tri thức RAG: với mỗi câu thử đã biết trước mục tài liệu đúng, xem hệ thống có lấy đúng
mục đó (đứng đầu? có được đưa vào prompt?) và câu không liên quan có bị kéo tài liệu vào không.

Gọi đúng endpoint thử tra cứu của content-svc (`POST /internal/knowledge-base/search-text`, cùng hàm tìm kiếm mà
giải thích RAG và AI Coach dùng), qua gateway bằng tài khoản admin. Mỗi câu tốn 1 lần tạo vector (embedding),
không tốn lượt chat LLM.

    python scripts/eval/kb_retrieval/kb_retrieval.py            # chạy, ghi output/kb_retrieval_<thời điểm>.csv + .md
    BASE_URL=http://localhost ADMIN_USER=admin ADMIN_PASSWORD=password123 python ...

Bộ 18 câu là bộ đã dùng khi hiệu chỉnh ngưỡng ngày 27/09 (10 câu Part 5 có đáp án, 7 câu chiến thuật Part 2/3/7 và
quản lý thời gian, 1 câu không liên quan). Phần thứ hai minh họa vì sao phải lấy tài liệu theo nhãn chủ đề của câu.
"""
import csv
import http.cookiejar
import json
import os
import sys
import time
import urllib.request
from pathlib import Path

BASE = os.environ.get("BASE_URL", "http://localhost") + "/api"
USER = os.environ.get("ADMIN_USER", "admin")
PASSWORD = os.environ.get("ADMIN_PASSWORD", "password123")
KB = "/content-svc/internal/knowledge-base"
OUT = Path(__file__).resolve().parent / "output"

# (nhóm, câu thử, bộ lọc, slug mục đúng; None = không nên có mục nào vào prompt)
CASES = [
    ("Part 5", "The report must be submitted ------- Friday. (A) by (B) until (C) on (D) at", {"parts": [5]}, "prep-time-and-deadlines"),
    ("Part 5", "The manager asked that all staff ------- the meeting. (A) attend (B) attends (C) attending (D) attended", {"parts": [5]}, "subjunctive-that-clause"),
    ("Part 5", "The new marketing plan was approved ------- by the board. (A) unanimous (B) unanimously (C) unanimity", {"parts": [5]}, "pos-adjective-adverb"),
    ("Part 5", "Please call me as soon as the shipment ------- . (A) arrives (B) will arrive (C) arrived", {"parts": [5]}, "tense-time-clause-future"),
    ("Part 5", "Only after the payment is received ------- the order be shipped. (A) will (B) does (C) has", {"parts": [5]}, "inversion"),
    ("Part 5", "This model is ------- lighter than the previous one. (A) much (B) very (C) most", {"parts": [5]}, "comparison-intensifiers"),
    ("Part 5", "Candidates ------- applications are incomplete will not be considered. (A) whose (B) who (C) which", {"parts": [5]}, "relative-pronouns"),
    ("Part 5", "We look forward to ------- you. (A) meet (B) meeting (C) met", {"parts": [5]}, "gerund-infinitive"),
    ("Part 5", "All visitors must return ------- badges. (A) their (B) they (C) them (D) theirs", {"parts": [5]}, "pos-pronouns"),
    ("Part 5", "____ the bad weather, the event was well attended. (A) Despite (B) Although", {"parts": [5]}, "conj-preposition-vs-conjunction"),
    ("Chiến thuật", "làm sao nghe Part 3 tốt hơn", {"parts": [3]}, "strategy-part34-preview"),
    ("Chiến thuật", "Look at the graphic. Which day will the photographer come?", {"parts": [3]}, "strategy-part34-graphic"),
    ("Chiến thuật", 'What does the woman imply when she says, "But the painters start on Wednesday"?', {"parts": [3]}, "strategy-implied-meaning"),
    ("Chiến thuật", "In which of the positions marked [1], [2], [3], and [4] does the following sentence best belong?", {"parts": [7]}, "strategy-part7-sentence-insertion"),
    ("Chiến thuật", "What is NOT included in the general admission price?", {"parts": [7]}, "strategy-part7-not-true"),
    ("Chiến thuật", "Tôi không đủ thời gian làm hết Part 7", {}, "tip-time-management"),
    ("Chiến thuật", "Where is the training workshop being held? (A) Next Thursday (B) In the main auditorium", {"parts": [2]}, "strategy-part2-responses"),
    ("Không liên quan", "Hôm nay trời đẹp quá, đi chơi không", {}, None),
]

# Minh họa: cùng một câu Part 5, thêm dần thông tin → mục nào vào prompt
TOPIC_SENTENCE = "The budget revisions will be reviewed at the ------- board session."
TOPIC_DEMO = [
    ("Chỉ câu hỏi", TOPIC_SENTENCE, {}),
    ("Câu + đáp án", TOPIC_SENTENCE + " (A) upcoming (B) rarely (C) soon (D) beside", {}),
    ("Câu + đáp án + Part 5", TOPIC_SENTENCE + " (A) upcoming (B) rarely (C) soon (D) beside", {"parts": [5]}),
    ("+ nhãn chủ đề Từ loại", TOPIC_SENTENCE + " (A) upcoming (B) rarely (C) soon (D) beside",
     {"parts": [5], "topicCodes": ["part-of-speech"]}),
]

opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))


def api(method: str, path: str, body=None):
    req = urllib.request.Request(BASE + path, method=method, headers={"Content-Type": "application/json"},
                                 data=json.dumps(body).encode() if body is not None else None)
    with opener.open(req, timeout=60) as r:
        return json.loads(r.read() or "null")


def fmt(results: list[dict], slug_of: dict, only_used=False) -> str:
    rows = [x for x in results if x.get("used")] if only_used else results[:3]
    return " · ".join(f"{slug_of.get(x['id'], x['id'])} ({x['distance']:.2f}"
                      + (f", {x['matchedBy']}" if x.get("matchedBy") else "") + ")" for x in rows) or "(không có)"


def main():
    api("POST", "/auth/login", {"usernameOrEmail": USER, "password": PASSWORD})
    kb = api("GET", KB)
    slug_of = {k["id"]: k["slug"] for k in kb}
    models = sorted({k.get("embeddingModel") or "?" for k in kb})
    OUT.mkdir(exist_ok=True)
    stamp = time.strftime("%Y%m%d_%H%M%S")

    rows, top1, in_prompt, n_expected = [], 0, 0, 0
    for i, (group, query, filters, want) in enumerate(CASES, 1):
        res = api("POST", f"{KB}/search-text", {"query": query, **filters})
        results = res["results"]
        first = slug_of.get(results[0]["id"]) if results else None
        used = [x for x in results if x.get("used")]
        want_row = next((x for x in results if slug_of.get(x["id"]) == want), None)
        if want is None:
            ok_prompt = not used
            ok_top1 = None
        else:
            n_expected += 1
            ok_top1 = first == want
            ok_prompt = any(slug_of.get(x["id"]) == want for x in used)
            top1 += ok_top1
        in_prompt += ok_prompt
        rows.append({
            "stt": i, "nhom": group, "cau_thu": query, "bo_loc": json.dumps(filters, ensure_ascii=False),
            "muc_dung": want or "(không nên có mục nào)",
            "dung_dau": "" if ok_top1 is None else ("đúng" if ok_top1 else "sai"),
            "vao_prompt_dung": "đúng" if ok_prompt else "sai",
            "khoang_cach_muc_dung": f"{want_row['distance']:.3f}" if want_row else "",
            "cac_muc_vao_prompt": fmt(results, slug_of, only_used=True),
            "top3": fmt(results, slug_of),
        })
        print(f"{'✓' if ok_prompt else '✗'} {i:2}. {want or '(không)'} ← {fmt(results, slug_of, only_used=True)}")

    demo = []
    for label, query, filters in TOPIC_DEMO:
        results = api("POST", f"{KB}/search-text", {"query": query, **filters})["results"]
        demo.append((label, fmt(results, slug_of, only_used=True), fmt(results, slug_of)))

    csv_path = OUT / f"kb_retrieval_{stamp}.csv"
    with csv_path.open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)

    dist_ok = [float(r["khoang_cach_muc_dung"]) for r in rows if r["khoang_cach_muc_dung"] and r["vao_prompt_dung"] == "đúng"]
    summary = [
        f"# Kiểm thử truy xuất kho tri thức — {time.strftime('%d/%m/%Y %H:%M')}",
        "",
        f"- Kho: {len(kb)} mục, vector tạo bằng {', '.join(models)}.",
        f"- Mục đúng **được đưa vào prompt: {in_prompt}/{len(CASES)}** (câu không liên quan tính đúng khi không có mục nào vào prompt).",
        f"- Mục đúng **đứng đầu: {top1}/{n_expected}** (bỏ câu không liên quan).",
        f"- Khoảng cách của mục đúng (khi vào prompt): {min(dist_ok):.2f}–{max(dist_ok):.2f}." if dist_ok else "",
        f"- Chi tiết từng câu: `{csv_path.name}`.",
        "",
        "## Vì sao phải lấy theo nhãn chủ đề của câu",
        f"Câu: *{TOPIC_SENTENCE}*",
        "",
        "| Thông tin gửi đi | Mục vào prompt | 3 mục gần nhất |",
        "|---|---|---|",
        *[f"| {a} | {b} | {c} |" for a, b, c in demo],
    ]
    md_path = OUT / f"kb_retrieval_{stamp}.md"
    md_path.write_text("\n".join(x for x in summary if x is not None) + "\n", encoding="utf-8")
    print(f"\nVào prompt đúng {in_prompt}/{len(CASES)}; đứng đầu {top1}/{n_expected}")
    print(f"Đã ghi {csv_path}\nĐã ghi {md_path}")


if __name__ == "__main__":
    sys.exit(main())
