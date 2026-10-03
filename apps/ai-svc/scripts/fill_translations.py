"""
Bổ sung bản dịch tiếng Việt còn thiếu cho ngân hàng câu hỏi: lời câu hỏi, phương án, đoạn văn /
transcript (Part 3/4/6/7). Đọc phần thiếu từ content-svc (GET /questions/internal/translations/missing),
dịch bằng LLM, ghi lại (PATCH /questions/internal/translations) — content-svc chỉ điền chỗ đang trống.

Tiết kiệm lượt gọi (key Gemini free khoảng 20 lượt/ngày mỗi model): gom nhiều câu ngắn một lượt
(--max-items / --max-chars), đoạn văn gom theo số ký tự; ghi ngay sau mỗi lượt nên dừng giữa chừng
không mất phần đã dịch. Hết hạn mức ngày thì dừng; chạy lại hôm sau sẽ chỉ dịch phần còn thiếu.

Sau khi dịch xong ngân hàng mẫu (mock): `npm run seed:export-labels` trong content-svc để lưu bản dịch
vào mock-labels.json, máy khác nạp ra giống hệt mà không gọi lại LLM.

    docker compose exec ai-svc python scripts/fill_translations.py --dry-run
    docker compose exec ai-svc python scripts/fill_translations.py --pool exam
"""
import argparse
import functools
import json
import os
import sys
import time

import httpx

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from app.core.config import settings  # noqa: E402
from app.core.llm_client import _is_daily_quota, llm_client  # noqa: E402

# In ngay (chạy nền ghi ra file vẫn thấy tiến độ)
print = functools.partial(print, flush=True)  # noqa: A001

CONTENT = os.getenv("CONTENT_SVC_URL", "http://content-svc:3002")
HEADERS = {"X-Internal-Secret": settings.internal_secret}

SENTENCE_SYSTEM = """Bạn dịch nội dung đề TOEIC Listening & Reading sang tiếng Việt cho người học.
Mỗi mục là câu hỏi, phương án trả lời hoặc từ / cụm từ (phương án Part 5/6). Dịch tự nhiên, sát nghĩa,
giữ nguyên tên riêng, số, giờ, tiền tệ. Từ / cụm từ đơn lẻ: ghi nghĩa ngắn gọn (kèm từ loại nếu cần
phân biệt, vd "cẩn thận (tính từ)"). Mục chỉ có chỗ trống hoặc ký hiệu thì để nguyên.
Trả JSON: {"items": [{"id": "<id>", "vi": "<bản dịch>"}]} — đủ mọi id được đưa."""

PASSAGE_SYSTEM = """Bạn dịch đoạn văn / bài nghe trong đề TOEIC sang tiếng Việt cho người học.
- Hội thoại / bài nói (Part 3/4) viết theo dòng, mỗi dòng một lượt lời có thể bắt đầu bằng người nói
  ("W:", "M:", "W2:", "Woman:", "Man:"…): dịch ĐÚNG số dòng, giữ thứ tự, đổi người nói thành
  "Nữ:" / "Nam:" (kèm số nếu có, vd "Nam 2:").
- Văn bản đọc (Part 6/7) dạng Markdown (bảng, danh sách, in đậm, văn bản ngăn bằng ---): giữ cấu trúc
  Markdown; chỗ trống {{1}}…{{4}} và vị trí [1]…[4] giữ nguyên ký hiệu.
Dịch tự nhiên, sát nghĩa, giữ tên riêng, số, giờ, tiền tệ.
Trả JSON: {"items": [{"id": "<id>", "vi": "<bản dịch>"}]} — đủ mọi id được đưa."""


def call(system: str, items: list[dict]) -> dict[str, str]:
    raw = llm_client.generate_json(system, json.dumps({"items": items}, ensure_ascii=False))
    return {str(it["id"]): (it.get("vi") or "").strip() for it in json.loads(raw).get("items", [])}


def chunks(items: list[dict], max_items: int, max_chars: int):
    batch, size = [], 0
    for it in items:
        n = len(it["text"])
        if batch and (len(batch) >= max_items or size + n > max_chars):
            yield batch
            batch, size = [], 0
        batch.append(it)
        size += n
    if batch:
        yield batch


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--pool", choices=["exam", "practice"], help="Chỉ dịch câu thuộc kho này")
    ap.add_argument("--only", choices=["sentences", "passages"], help="Chỉ dịch câu/phương án hoặc chỉ đoạn văn")
    ap.add_argument("--max-items", type=int, default=150, help="Số câu / phương án tối đa mỗi lượt gọi")
    ap.add_argument("--max-chars", type=int, default=9000, help="Số ký tự tối đa mỗi lượt gọi")
    ap.add_argument("--sleep", type=float, default=12.0, help="Giây nghỉ giữa hai lượt gọi")
    ap.add_argument("--dry-run", action="store_true", help="Chỉ đếm phần thiếu và số lượt gọi dự kiến")
    args = ap.parse_args()

    params = {"limit": 2000, **({"pool": args.pool} if args.pool else {})}
    r = httpx.get(f"{CONTENT}/questions/internal/translations/missing", params=params, headers=HEADERS, timeout=60)
    r.raise_for_status()
    data = r.json()

    # Câu / phương án: id "q:<qid>" hoặc "c:<qid>:<cid>"
    sentences = []
    for q in data["questions"]:
        if q.get("content"):
            sentences.append({"id": f"q:{q['id']}", "text": q["content"]})
        for c in q.get("choices") or []:
            sentences.append({"id": f"c:{q['id']}:{c['id']}", "text": c["content"]})
    passages = [{"id": p["id"], "text": p["text"]} for p in data["passages"]]
    if args.only == "sentences":
        passages = []
    if args.only == "passages":
        sentences = []

    s_batches = list(chunks(sentences, args.max_items, args.max_chars))
    p_batches = list(chunks(passages, 8, args.max_chars))
    print(f"Thiếu dịch: {len(sentences)} câu / phương án, {len(passages)} đoạn "
          f"→ dự kiến {len(s_batches) + len(p_batches)} lượt gọi LLM")
    if args.dry_run:
        return

    done = {"questions": 0, "choices": 0, "passages": 0}
    jobs = [(SENTENCE_SYSTEM, b, "s") for b in s_batches] + [(PASSAGE_SYSTEM, b, "p") for b in p_batches]
    for n, (system, batch, kind) in enumerate(jobs, 1):
        got = None
        for attempt in range(3):
            try:
                got = call(system, batch)
                break
            except Exception as e:  # 429 / hết hạn mức / JSON hỏng
                if _is_daily_quota(e):
                    print(f"Hết hạn mức LLM hôm nay sau {n - 1}/{len(jobs)} lượt. Chạy lại sau để dịch tiếp.")
                    print(f"Đã ghi: {done}")
                    return
                wait = 30 * (attempt + 1)
                print(f"  lỗi ({e.__class__.__name__}: {str(e)[:120]}), chờ {wait}s")
                time.sleep(wait)
        if not got:
            print(f"  bỏ qua lượt {n} sau 3 lần lỗi")
            continue

        if kind == "s":
            by_q: dict[str, dict] = {}
            for it in batch:
                vi = got.get(it["id"])
                if not vi:
                    continue
                parts = it["id"].split(":")
                q = by_q.setdefault(parts[1], {"id": parts[1], "choices": []})
                if parts[0] == "q":
                    q["translation"] = vi
                else:
                    q["choices"].append({"id": parts[2], "translation": vi})
            body = {"questions": list(by_q.values())}
        else:
            body = {"passages": [{"id": it["id"], "translation": got[it["id"]]} for it in batch if got.get(it["id"])]}

        resp = httpx.patch(f"{CONTENT}/questions/internal/translations", json=body, headers=HEADERS, timeout=60)
        resp.raise_for_status()
        for k, v in resp.json().items():
            done[k] += v
        print(f"  lượt {n}/{len(jobs)} ({llm_client.last_model}): {resp.json()}")
        if n < len(jobs):
            time.sleep(args.sleep)

    print(f"\nXong. Đã ghi: {done}")


if __name__ == "__main__":
    main()
