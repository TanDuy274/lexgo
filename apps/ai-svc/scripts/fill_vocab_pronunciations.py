"""
Điền bù phiên âm IPA theo giọng (Mỹ + Anh) cho từ tiếng Anh của kho chung. Đọc từ content-svc
(GET /vocabulary/internal/pronunciation-status), nhờ LLM viết phiên âm Mỹ và Anh cho từ còn thiếu giọng nào
đó, ghi lại (PATCH /vocabulary/internal/:id/pronunciation) — mặc định chỉ điền giọng đang trống, không đè
phiên âm admin đã soạn; `--overwrite` ghi đè cả giọng đã có (sửa lại hàng loạt).

Gom nhiều từ một lượt (--batch); ghi ngay sau mỗi lượt nên dừng giữa chừng không mất phần đã làm. Hết hạn mức
LLM trong ngày thì dừng; chạy lại hôm sau chỉ làm phần còn thiếu.

    docker compose exec ai-svc python scripts/fill_vocab_pronunciations.py --dry-run
    docker compose exec ai-svc python scripts/fill_vocab_pronunciations.py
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
from app.services.vocabulary_generator import normalize_ipa  # noqa: E402

print = functools.partial(print, flush=True)  # noqa: A001

CONTENT = os.getenv("CONTENT_SVC_URL", "http://content-svc:3002")
HEADERS = {"X-Internal-Secret": settings.internal_secret}

SYSTEM = """Bạn là chuyên gia ngữ âm tiếng Anh. Với mỗi từ / cụm từ, viết phiên âm IPA theo HAI giọng:
- us: giọng Mỹ (General American), vd. memo → /ˈmemoʊ/
- uk: giọng Anh (British, Received Pronunciation), vd. memo → /ˈmeməʊ/
Mỗi phiên âm đặt trong cặp dấu / /, dùng ký tự IPA chuẩn (ɪ ʊ ɔ ə æ ʌ θ ð ʃ ʒ ŋ ː ˈ ˌ), KHÔNG dùng chữ hoa I, U, Ɔ hay dấu : ' thay
cho ː ˈ. Hai giọng đọc giống nhau thì viết giống nhau. Cụm từ nhiều chữ thì phiên âm cả cụm. Có thể có "ipa_hint" là phiên âm
đang lưu (không rõ giọng nào, có thể sai): chỉ để tham khảo, hãy viết lại đúng cho từng giọng.
Trả JSON: {"items": [{"id": "<id>", "us": "/…/", "uk": "/…/"}]} — đủ mọi id được đưa."""


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--batch", type=int, default=25, help="Số từ mỗi lượt gọi LLM")
    ap.add_argument("--limit", type=int, default=2000, help="Số từ tối đa lần chạy này")
    ap.add_argument("--sleep", type=float, default=8.0, help="Giây nghỉ giữa hai lượt gọi")
    ap.add_argument("--overwrite", action="store_true", help="Ghi đè cả giọng đã có (mặc định chỉ điền chỗ trống)")
    ap.add_argument("--dry-run", action="store_true", help="Chỉ đếm từ cần làm và số lượt gọi dự kiến")
    args = ap.parse_args()

    r = httpx.get(f"{CONTENT}/vocabulary/internal/pronunciation-status", params={"limit": 5000},
                  headers=HEADERS, timeout=60)
    r.raise_for_status()
    words = r.json()
    todo = [w for w in words
            if args.overwrite or not ((w.get("pronunciationVariants") or {}).get("us")
                                      and (w.get("pronunciationVariants") or {}).get("uk"))][: args.limit]
    batches = [todo[i:i + args.batch] for i in range(0, len(todo), args.batch)]
    print(f"Từ kho chung: {len(words)} · cần phiên âm: {len(todo)} từ → dự kiến {len(batches)} lượt gọi LLM")
    if args.dry_run:
        return

    filled = 0
    for n, batch in enumerate(batches, 1):
        items = [{"id": w["id"], "word": w["word"], "part_of_speech": w.get("partOfSpeech"),
                  "ipa_hint": w.get("pronunciation") or ""} for w in batch]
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

        for w in batch:
            it = got.get(w["id"]) or {}
            variants = {k: normalize_ipa(it.get(k)) for k in ("us", "uk")}
            variants = {k: v for k, v in variants.items() if v}
            if not variants:
                continue
            resp = httpx.patch(f"{CONTENT}/vocabulary/internal/{w['id']}/pronunciation",
                               params={"overwrite": "1"} if args.overwrite else {},
                               json={"variants": variants}, headers=HEADERS, timeout=30)
            if resp.status_code == 200:
                filled += 1
            else:
                print(f"  {w['word']}: content-svc trả {resp.status_code}")
        print(f"Lượt {n}/{len(batches)}: đã điền {filled} từ")
        if n < len(batches):
            time.sleep(args.sleep)
    print(f"Xong: điền {filled}/{len(todo)} từ")


if __name__ == "__main__":
    main()
