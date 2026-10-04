"""
Bổ sung thông tin học kèm cho từ vựng kho chung: bản dịch câu ví dụ, họ từ, đồng nghĩa, trái nghĩa, cụm
từ hay đi kèm. Đọc từ còn thiếu từ content-svc (GET /vocabulary/internal/missing-details), sinh bằng LLM
theo nghĩa + câu ví dụ đang có (không đổi nghĩa / ví dụ), ghi lại (PATCH /vocabulary/internal/:id/details)
— content-svc chỉ điền ô đang trống, không đè phần admin đã soạn.

Gom nhiều từ một lượt (--batch, key Gemini free khoảng 20 lượt/ngày mỗi model); ghi ngay sau mỗi lượt nên
dừng giữa chừng không mất phần đã làm. Hết hạn mức ngày thì dừng; chạy lại hôm sau chỉ làm phần còn thiếu.

    docker compose exec ai-svc python scripts/fill_vocab_details.py --dry-run
    docker compose exec ai-svc python scripts/fill_vocab_details.py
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

print = functools.partial(print, flush=True)  # noqa: A001

CONTENT = os.getenv("CONTENT_SVC_URL", "http://content-svc:3002")
HEADERS = {"X-Internal-Secret": settings.internal_secret}

SYSTEM = """Bạn là chuyên gia từ vựng TOEIC, soạn thẻ từ cho người Việt học TOEIC.
Mỗi mục là một từ đã có nghĩa và câu ví dụ. GIỮ ĐÚNG nghĩa đó (đừng chuyển sang nghĩa khác của từ), bổ sung:
- example_translation: bản dịch tiếng Việt tự nhiên của câu ví dụ đã cho ("" nếu không có câu ví dụ).
- word_family: 0–3 từ CÙNG GỐC nhưng KHÁC từ loại (carry → carrier, carriage); không lặp lại chính từ đó.
- synonyms / antonyms: 0–3 từ mỗi loại, đúng nghĩa đã cho trong ngữ cảnh TOEIC; không có thì [].
- collocations: 0–3 cụm hay đi với từ này trong TOEIC.
Mọi meaning_vi ngắn gọn (1–5 chữ). part_of_speech dùng: noun, verb, adj, adv, prep, conj, pron, phrase, phrasal verb.
Trả JSON: {"items": [{"id": "<id>", "example_translation": "...",
  "word_family": [{"word": "...", "part_of_speech": "...", "meaning_vi": "..."}],
  "synonyms": [{"word": "...", "part_of_speech": "...", "meaning_vi": "..."}],
  "antonyms": [...], "collocations": [{"phrase": "...", "meaning_vi": "..."}]}]} — đủ mọi id được đưa."""


def words(lst):
    return [
        {"word": w["word"], "partOfSpeech": w.get("part_of_speech"), "meaningVi": w.get("meaning_vi", "")}
        for w in lst or [] if isinstance(w, dict) and w.get("word")
    ]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--batch", type=int, default=12, help="Số từ mỗi lượt gọi LLM")
    ap.add_argument("--limit", type=int, default=300, help="Số từ tối đa lần chạy này")
    ap.add_argument("--sleep", type=float, default=12.0, help="Giây nghỉ giữa hai lượt gọi")
    ap.add_argument("--dry-run", action="store_true", help="Chỉ đếm từ còn thiếu và số lượt gọi dự kiến")
    args = ap.parse_args()

    r = httpx.get(f"{CONTENT}/vocabulary/internal/missing-details", params={"limit": args.limit},
                  headers=HEADERS, timeout=60)
    r.raise_for_status()
    todo = r.json()
    batches = [todo[i:i + args.batch] for i in range(0, len(todo), args.batch)]
    print(f"Thiếu chi tiết: {len(todo)} từ → dự kiến {len(batches)} lượt gọi LLM")
    if args.dry_run:
        return

    filled = 0
    for n, batch in enumerate(batches, 1):
        items = [{"id": w["id"], "word": w["word"], "part_of_speech": w.get("partOfSpeech"),
                  "meaning_vi": w.get("meaningVi"), "example_sentence": w.get("exampleSentence") or ""}
                 for w in batch]
        got = None
        for attempt in range(3):
            try:
                raw = llm_client.generate_json(SYSTEM, json.dumps({"items": items}, ensure_ascii=False))
                got = {str(it.get("id")): it for it in json.loads(raw).get("items", [])}
                break
            except Exception as e:  # 429 / hết hạn mức / JSON hỏng
                if _is_daily_quota(e):
                    print(f"Hết hạn mức LLM hôm nay sau {n - 1}/{len(batches)} lượt. Chạy lại sau để làm tiếp.")
                    print(f"Đã điền: {filled} từ")
                    return
                wait = 30 * (attempt + 1)
                print(f"  lỗi ({e.__class__.__name__}: {str(e)[:120]}), chờ {wait}s")
                time.sleep(wait)
        if not got:
            print(f"  bỏ qua lượt {n} sau 3 lần lỗi")
            continue

        ok = 0
        for w in batch:
            it = got.get(w["id"])
            if not it:
                continue
            body = {
                "exampleTranslation": (it.get("example_translation") or "").strip() or None,
                "wordFamily": words(it.get("word_family")),
                "synonyms": words(it.get("synonyms")),
                "antonyms": words(it.get("antonyms")),
                "collocations": [{"phrase": c["phrase"], "meaningVi": c.get("meaning_vi", "")}
                                 for c in it.get("collocations") or [] if isinstance(c, dict) and c.get("phrase")],
            }
            if body["exampleTranslation"] is None:
                del body["exampleTranslation"]
            resp = httpx.patch(f"{CONTENT}/vocabulary/internal/{w['id']}/details", json=body, headers=HEADERS,
                               timeout=30)
            if resp.status_code >= 400:
                print(f"  {w['word']}: {resp.status_code} {resp.text[:150]}")
                continue
            if resp.json().get("filled"):
                ok += 1
        filled += ok
        print(f"  lượt {n}/{len(batches)} ({llm_client.last_model}): điền {ok}/{len(batch)} từ")
        if n < len(batches):
            time.sleep(args.sleep)

    print(f"\nXong. Đã điền: {filled} từ")


if __name__ == "__main__":
    main()
