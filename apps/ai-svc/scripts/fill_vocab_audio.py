"""
Sinh bù giọng đọc còn thiếu cho từ vựng kho chung (tiếng Anh: Mỹ + Anh; tiếng Trung / Nhật: một giọng),
theo VOICES_BY_LANGUAGE của tts_service. Đọc trạng thái từ content-svc (GET /vocabulary/internal/audio-status),
chỉ sinh giọng còn thiếu, ghi lại từng giọng (PATCH /vocabulary/internal/:id/audio). Dùng edge-tts, không tốn
lượt LLM. Chạy lại được: từ đủ giọng thì bỏ qua.

    docker compose exec ai-consumer python scripts/fill_vocab_audio.py --dry-run
    docker compose exec ai-consumer python scripts/fill_vocab_audio.py
"""
import argparse
import asyncio
import functools
import os
import sys

import httpx

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from app.core.config import settings  # noqa: E402
from app.services.tts_service import VOICES_BY_LANGUAGE, generate_audio_from_text  # noqa: E402

print = functools.partial(print, flush=True)  # noqa: A001

CONTENT = os.getenv("CONTENT_SVC_URL", "http://content-svc:3002")
HEADERS = {"X-Internal-Secret": settings.internal_secret}


async def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dry-run", action="store_true", help="Chỉ đếm giọng còn thiếu")
    args = ap.parse_args()

    async with httpx.AsyncClient(timeout=30) as client:
        r = await client.get(f"{CONTENT}/vocabulary/internal/audio-status", params={"limit": 5000}, headers=HEADERS)
        r.raise_for_status()
        todo = []
        for w in r.json():
            have = w.get("audioVariants") or {}
            voices = VOICES_BY_LANGUAGE.get(w.get("language") or "en", VOICES_BY_LANGUAGE["en"])
            missing = [(a, v) for a, v in voices if not have.get(a)]
            if missing:
                todo.append((w, missing))
        n_voices = sum(len(m) for _, m in todo)
        print(f"Thiếu giọng: {len(todo)} từ, {n_voices} file audio")
        if args.dry_run:
            return

        done = failed = 0
        for i, (w, missing) in enumerate(todo, 1):
            for accent, voice in missing:
                try:
                    url = await generate_audio_from_text(w["word"], voice=voice, folder="vocabulary")
                    resp = await client.patch(f"{CONTENT}/vocabulary/internal/{w['id']}/audio",
                                              json={"audioUrl": url, "accent": accent}, headers=HEADERS)
                    resp.raise_for_status()
                    done += 1
                except Exception as e:  # mạng / edge-tts lỗi: bỏ qua, lần chạy sau làm tiếp
                    failed += 1
                    print(f"  {w['word']} ({accent}): {e.__class__.__name__}: {str(e)[:120]}")
            if i % 20 == 0:
                print(f"  {i}/{len(todo)} từ")
        print(f"\nXong. Đã sinh {done} file, lỗi {failed}")


if __name__ == "__main__":
    asyncio.run(main())
