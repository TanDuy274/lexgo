"""
Chép transcript tiếng Anh cho bài nghe Part 3/4 chỉ có audio (đề mẫu nhập từ nguồn thiếu transcript,
vd data/final_test_1.json qua `npm run seed:partial`). Đọc từ content-svc
(GET /questions/internal/transcripts/missing), cho LLM nghe audio (Gemini nhận audio qua lớp tương
thích OpenAI) rồi ghi lại (PATCH /questions/internal/transcripts — chỉ điền đoạn đang trống).

Đối chiếu trước khi ghi: nếu đoạn đã có bản dịch theo lượt lời ("Nữ: …" / "Nam: …"), transcript Part 3
phải có cùng số lượt và cùng thứ tự người nói; lệch thì thử lại một lần (kèm số lượt mong đợi), vẫn
lệch thì bỏ qua và báo, không ghi bừa. Part 4 (một người nói) chỉ kiểm tra độ dài hợp lý.

Sau khi chép xong: xuất bản các đề luyện Part 3/4 đang nháp, chạy fill_translations.py cho câu hỏi
còn thiếu dịch, rồi `npm run seed:export-labels` để lưu transcript vào mock-labels.json.

    docker compose exec ai-svc python scripts/fill_transcripts.py --dry-run --limit 2
    docker compose exec ai-svc python scripts/fill_transcripts.py
"""
import argparse
import base64
import functools
import os
import re
import sys
import time

import httpx

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from app.core.config import settings  # noqa: E402
from app.core.llm_client import _is_daily_quota, llm_client  # noqa: E402

print = functools.partial(print, flush=True)  # noqa: A001

CONTENT = os.getenv("CONTENT_SVC_URL", "http://content-svc:3002")
HEADERS = {"X-Internal-Secret": settings.internal_secret}

PROMPTS = {
    "P3": (
        "Transcribe this TOEIC Part 3 conversation audio verbatim in English. One line per speaking turn, "
        "prefixed with W: or M: (W2: / M2: for a second woman / man). Skip the narrator intro "
        "('Questions … refer to the following conversation') and any questions read after the conversation. "
        "Output only the transcript lines."
    ),
    "P4": (
        "Transcribe this TOEIC Part 4 talk audio verbatim in English as one paragraph, without speaker labels. "
        "Skip the narrator intro ('Questions … refer to the following …') and any questions read after the talk. "
        "Output only the transcript."
    ),
}


def internal_url(url: str) -> str:
    return url.replace(
        settings.minio_public_base_url, f"http://{settings.minio_endpoint}:{settings.minio_port}"
    ).replace("localhost", "minio")


def expected_turns(translation: str | None) -> list[str]:
    """Thứ tự người nói theo bản dịch: "Nữ: …" → W, "Nam 2: …" → M2."""
    out = []
    for line in (translation or "").splitlines():
        m = re.match(r"^\s*(Nữ|Nam)\s*(\d?)\s*:", line)
        if m:
            out.append(("W" if m.group(1) == "Nữ" else "M") + (m.group(2) if m.group(2) not in ("", "1") else ""))
    return out


def turns(transcript: str) -> list[str]:
    out = []
    for line in transcript.splitlines():
        m = re.match(r"^\s*([WM])(\d?)\s*:", line)
        if m:
            out.append(m.group(1) + (m.group(2) if m.group(2) not in ("", "1") else ""))
    return out


def clean(text: str, part: str) -> str:
    text = text.strip().strip("`").strip()
    if part == "P3":
        lines = [re.sub(r"^\s*\*{0,2}([WM]\d?)\s*:\*{0,2}\s*", r"\1: ", l).strip()
                 for l in text.splitlines() if l.strip()]
        return "\n".join(lines)
    return re.sub(r"\s+", " ", text)


def transcribe(audio: bytes, fmt: str, part: str, hint: str = "") -> str:
    r = llm_client.chat(messages=[{"role": "user", "content": [
        {"type": "text", "text": PROMPTS[part] + hint},
        {"type": "input_audio", "input_audio": {"data": base64.b64encode(audio).decode(), "format": fmt}},
    ]}])
    return clean(r.choices[0].message.content or "", part)


def check(part: str, transcript: str, translation: str | None) -> str | None:
    """Lý do không khớp (None = dùng được)."""
    if len(transcript) < 120:
        return f"quá ngắn ({len(transcript)} ký tự)"
    if part == "P3":
        got, want = turns(transcript), expected_turns(translation)
        if not got:
            return "không có lượt lời W:/M:"
        if want and got != want:
            return f"lượt lời {got} ≠ bản dịch {want}"
    return None


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--limit", type=int, default=200)
    ap.add_argument("--sleep", type=float, default=8.0, help="Giây nghỉ giữa hai lần gọi")
    ap.add_argument("--dry-run", action="store_true", help="In transcript, không ghi")
    args = ap.parse_args()

    r = httpx.get(f"{CONTENT}/questions/internal/transcripts/missing", params={"limit": args.limit},
                  headers=HEADERS, timeout=60)
    r.raise_for_status()
    items = r.json()
    print(f"{len(items)} bài nghe chưa có transcript")
    ok = skipped = 0
    for n, it in enumerate(items, 1):
        part = it["partCode"]
        try:
            audio = httpx.get(internal_url(it["audioUrl"]), timeout=60).content
        except Exception as e:
            print(f"! {it['id'][:8]} không tải được audio: {e}")
            skipped += 1
            continue
        fmt = "wav" if it["audioUrl"].lower().endswith(".wav") else "mp3"
        want = expected_turns(it.get("translation"))
        transcript, problem = "", "chưa chép"
        for attempt in range(2):
            hint = ""
            if attempt and want:
                hint = (f" The conversation has exactly {len(want)} speaking turns in this speaker order: "
                        f"{', '.join(want)}.")
            try:
                transcript = transcribe(audio, fmt, part, hint)
            except Exception as e:
                if _is_daily_quota(e):
                    print(f"Hết hạn mức LLM hôm nay sau {n - 1}/{len(items)} bài. Đã ghi {ok}. Chạy lại sau.")
                    return
                print(f"  lỗi ({e.__class__.__name__}: {str(e)[:120]}), chờ 30s")
                time.sleep(30)
                continue
            problem = check(part, transcript, it.get("translation"))
            if not problem:
                break
        label = f"[{n}/{len(items)}] {part} {it['id'][:8]} ({llm_client.last_model})"
        if problem:
            print(f"{label}: BỎ QUA — {problem}")
            skipped += 1
        elif args.dry_run:
            print(f"{label}:\n{transcript}\n")
        else:
            resp = httpx.patch(f"{CONTENT}/questions/internal/transcripts",
                               json={"passages": [{"id": it["id"], "transcript": transcript}]},
                               headers=HEADERS, timeout=30)
            resp.raise_for_status()
            ok += resp.json().get("passages", 0)
            print(f"{label}: đã ghi ({len(turns(transcript)) or 1} lượt lời)")
        if n < len(items):
            time.sleep(args.sleep)
    print(f"\nXong: ghi {ok}, bỏ qua {skipped}" + (" (dry-run)" if args.dry_run else ""))


if __name__ == "__main__":
    main()
