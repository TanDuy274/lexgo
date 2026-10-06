"""
Điền nhãn còn thiếu cho ngân hàng câu hỏi bằng LLM: độ khó, chủ đề ngữ pháp / từ vựng, dạng câu,
và giải thích cho câu chưa có. Dùng cho dữ liệu mẫu (mock) để analytics có nhãn mà tính.

Tiết kiệm lượt gọi (key Gemini free chỉ khoảng 20 lượt/ngày cho mỗi model): mỗi lần gọi gom nhiều
nhóm câu cùng Part (tối đa --max-questions câu / --max-chars ký tự đoạn văn), nghỉ --sleep giây giữa
hai lần gọi; 429 theo phút thì chờ rồi thử lại, hết hạn mức ngày thì dừng. Hạn mức tính riêng theo
model → --model để dùng model khác còn lượt (vd. gemini-3.5-flash).
Chạy lại được bất cứ lúc nào: chỉ lấy các câu còn thiếu, nên hết hạn mức thì hôm sau chạy tiếp.
Nhãn đã có (vd. dạng câu nhận ra lúc seed) được giữ, AI chỉ bổ sung.

    docker compose exec ai-svc python scripts/fill_bank_labels.py --dry-run --limit 10
    docker compose exec ai-svc python scripts/fill_bank_labels.py

Dạng câu Part 1 (theo tranh) cho câu đã có nhãn khác: --formats P1 (AI suy tranh từ đáp án + giải thích, gom nhiều câu
một lần gọi); thêm --image để AI nhìn tranh (mỗi câu một lần gọi, chính xác hơn, tốn hạn mức Gemini hơn).
Part 2 không cần: content-svc tự gắn theo câu chữ (npm run label:p2-formats).

    docker compose exec ai-svc python scripts/fill_bank_labels.py --formats P1 --dry-run
"""
import argparse
import json
import os
import sys
import time

import httpx

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from app.core.config import settings  # noqa: E402
from app.core.llm_client import llm_client  # noqa: E402

CONTENT = os.getenv("CONTENT_SVC_URL", "http://content-svc:3002")
HEADERS = {"X-Internal-Secret": settings.internal_secret}

# Dạng câu hợp lệ theo Part (docs/chuan_de_toeic_lr.md §3), giống FORMATS_BY_PART ở web-admin
FORMATS_BY_PART = {
    "P1": ["photo-one-person", "photo-people", "photo-scene"],
    "P2": ["wh-question", "yes-no-question", "tag-negative-question", "choice-question", "request-suggestion",
           "statement"],
    "P3": ["graphic", "implied-meaning", "not-true", "main-idea", "detail", "inference"],
    "P4": ["graphic", "implied-meaning", "not-true", "main-idea", "detail", "inference"],
    "P5": ["grammar", "vocabulary"],
    "P6": ["sentence-insertion", "grammar", "vocabulary"],
    "P7": [
        "main-idea", "detail", "inference", "not-true", "implied-meaning",
        "sentence-insertion", "cross-reference", "vocabulary-in-context",
    ],
}

SYSTEM = """Bạn là chuyên gia ra đề TOEIC Listening & Reading. Gắn nhãn cho từng câu hỏi được đưa.
Chỉ dùng id có trong danh mục; không chắc thì để mảng rỗng. Trả JSON đúng dạng:
{"items": [{"id": "<id câu>", "difficulty": "easy|medium|hard", "grammarTopicIds": [..],
  "vocabTopicIds": [..], "questionFormatIds": [..], "explanation": "<chỉ khi được yêu cầu>"}]}
Quy tắc:
- Độ khó theo thang TOEIC: easy ~ người mục tiêu dưới 500, medium ~ 500-750, hard ~ trên 750.
  Đánh giá theo độ khó thật của câu (từ vựng, bẫy, suy luận), không mặc định medium.
- Part 5/6: mỗi câu có ít nhất 1 chủ đề ngữ pháp hoặc từ vựng; dạng câu "grammar" hoặc
  "vocabulary" (câu chèn câu Part 6 là "sentence-insertion").
- Part 1-4 và 7: chủ đề từ vựng theo bối cảnh (công sở, du lịch…); ngữ pháp thường để rỗng.
- Part 1: ĐÚNG 1 dạng câu theo nội dung tranh: photo-one-person (đúng 1 người), photo-people (từ 2 người trở lên),
  photo-scene (không có người: đồ vật, phong cảnh). Suy ra tranh từ ảnh (nếu có), đáp án đúng và "pictureNote"
  (giải thích có sẵn); phương án SAI thường nhắc tới người / vật KHÔNG có trong tranh, đừng dựa vào chúng.
- Part 2: ĐÚNG 1 dạng câu theo câu hỏi: wh-question, yes-no-question, tag-negative-question (câu hỏi đuôi / phủ định),
  choice-question (A or B), request-suggestion (đề nghị / yêu cầu / gợi ý), statement (câu trần thuật).
- Part 7 bộ nhiều văn bản (ngăn bằng ---): câu cần ghép thông tin từ 2 văn bản là "cross-reference".
- "explanation": chỉ viết cho câu có "needExplanation": true. Tiếng Việt, 2-4 câu: vì sao đáp án
  đúng, vì sao phương án khác sai / bẫy gì. Không nhắc số thứ tự câu trong đề."""


def get(path: str, **params):
    r = httpx.get(f"{CONTENT}{path}", params=params, headers=HEADERS, timeout=30)
    r.raise_for_status()
    return r.json()


def taxonomy():
    grammar = get("/taxonomy/grammar-topics")
    vocab = get("/taxonomy/vocab-topics")
    formats = get("/taxonomy/question-formats")
    return (
        [{"id": t["id"], "name": t["name"]} for t in grammar],
        [{"id": t["id"], "name": t["name"]} for t in vocab],
        {f["code"]: f["id"] for f in formats},
    )


def batches(questions: list[dict], max_q: int, max_chars: int):
    """Gom theo Part: câu lẻ và các nhóm câu (mỗi nhóm giữ nguyên, đoạn văn gửi một lần) đến khi
    đủ `max_q` câu hoặc `max_chars` ký tự đoạn văn."""
    units: dict[str, list[list[dict]]] = {}
    groups: dict[str, list[dict]] = {}
    for q in questions:
        if q["passageId"]:
            if q["passageId"] not in groups:
                groups[q["passageId"]] = []
                units.setdefault(q["partCode"], []).append(groups[q["passageId"]])
            groups[q["passageId"]].append(q)
        else:
            units.setdefault(q["partCode"], []).append([q])
    for part_units in units.values():
        batch: list[list[dict]] = []
        n = chars = 0
        for u in part_units:
            size, length = len(u), len(u[0].get("passage") or "")
            if batch and (n + size > max_q or chars + length > max_chars):
                yield batch
                batch, n, chars = [], 0, 0
            batch.append(u)
            n, chars = n + size, chars + length
        if batch:
            yield batch


def prompt(batch: list[list[dict]], grammar, vocab, format_ids: dict) -> str:
    part = batch[0][0]["partCode"]
    allowed = [{"id": format_ids[c], "code": c} for c in FORMATS_BY_PART.get(part, []) if c in format_ids]

    def item(q: dict) -> dict:
        return {
            "id": q["id"],
            "question": q["content"] or "(không in; xem đáp án)",
            "choices": [
                f"({c['label']}) {c['content']}" + ("  ← đúng" if c["isCorrect"] else "")
                for c in q["choices"]
            ],
            "needExplanation": not (q.get("explanation") or "").strip(),
            **({"pictureNote": (q.get("explanation") or "")[:600]} if part == "P1" and q.get("explanation") else {}),
        }

    blocks = []
    for unit in batch:
        passage = unit[0].get("passage")
        blocks.append({"passage": passage, "questions": [item(q) for q in unit]} if passage else item(unit[0]))
    menu = {"grammar": grammar, "vocab": vocab, "formats": allowed}
    return (
        f"TOEIC {part}. Mỗi mục là một câu lẻ hoặc một nhóm câu dùng chung đoạn văn / transcript.\n"
        f"{json.dumps(blocks, ensure_ascii=False, indent=1)}\n\n"
        f"Danh mục:\n{json.dumps(menu, ensure_ascii=False)}"
    )


def call_llm(user: str, image_url: str | None = None, retries: int = 4) -> dict:
    wait = 30
    for attempt in range(retries):
        try:
            # Part 1: ảnh đen trắng như học viên thấy
            return json.loads(llm_client.generate_json(SYSTEM, user, image_url, bool(image_url)))
        except Exception as e:  # 429 / hết hạn mức / JSON hỏng
            msg = str(e)
            if "PerDay" in msg or "per day" in msg.lower():
                raise SystemExit(f"Hết hạn mức ngày của API key. Chạy lại script sau. ({msg[:160]})")
            if attempt == retries - 1:
                raise
            print(f"   lỗi ({msg[:120]}), chờ {wait}s rồi thử lại…")
            time.sleep(wait)
            wait *= 2
    return {}


def merge(q: dict, s: dict, grammar_ids: set, vocab_ids: set, allowed_formats: set, single_format: bool) -> dict:
    """Giữ nhãn đã có, chỉ bổ sung phần thiếu; bỏ id ngoài danh mục."""
    ids = lambda xs, ok: [int(x) for x in (xs or []) if str(x).isdigit() and int(x) in ok]  # noqa: E731
    body: dict = {}
    if not q["difficulty"] and s.get("difficulty") in ("easy", "medium", "hard"):
        body["difficulty"] = s["difficulty"]
    if not q["grammarTopicIds"] and not q["vocabTopicIds"]:
        body["grammarTopicIds"] = ids(s.get("grammarTopicIds"), grammar_ids)
        body["vocabTopicIds"] = ids(s.get("vocabTopicIds"), vocab_ids)
    extra = [f for f in ids(s.get("questionFormatIds"), allowed_formats) if f not in q["questionFormatIds"]]
    if single_format:  # Part 1/2: mỗi câu đúng 1 dạng
        extra = [] if any(f in allowed_formats for f in q["questionFormatIds"]) else extra[:1]
    if extra:
        body["questionFormatIds"] = q["questionFormatIds"] + extra
    expl = (s.get("explanation") or "").strip()
    if expl and not (q.get("explanation") or "").strip():
        body["explanation"] = expl
    return body


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="Chỉ in đề xuất, không ghi")
    ap.add_argument("--limit", type=int, default=500, help="Số câu tối đa lấy về")
    ap.add_argument("--max-questions", type=int, default=30, help="Số câu tối đa mỗi lần gọi")
    ap.add_argument("--max-chars", type=int, default=15000, help="Tổng độ dài đoạn văn tối đa mỗi lần gọi")
    ap.add_argument("--sleep", type=float, default=15.0, help="Giây nghỉ giữa hai lần gọi")
    ap.add_argument("--model", help="Model khác model mặc định (hạn mức free tính riêng theo model)")
    ap.add_argument("--formats", metavar="PART", help="Chỉ lấy câu của Part này chưa có dạng câu riêng (vd. P1)")
    ap.add_argument("--image", action="store_true", help="Part 1: gửi kèm tranh, mỗi câu một lần gọi")
    args = ap.parse_args()
    if args.model:
        llm_client.use_model(args.model)

    grammar, vocab, format_ids = taxonomy()
    if args.formats:
        questions = get("/questions/internal/for-tagging", limit=args.limit, missingFormat=args.formats)
    else:
        questions = get("/questions/internal/for-tagging", limit=args.limit, withExplanation=1)
    per_image = args.image and args.formats == "P1"
    todo = list(batches(questions, 1 if per_image else args.max_questions, args.max_chars))
    print(f"{len(questions)} câu cần bổ sung → {len(todo)} lần gọi LLM ({llm_client.model})")

    done = skipped = 0
    for i, units in enumerate(todo, 1):
        batch = [q for u in units for q in u]
        part = batch[0]["partCode"]
        label = f"{batch[0]['code'] or part} … {batch[-1]['code'] or part}"
        allowed = {format_ids[c] for c in FORMATS_BY_PART.get(part, []) if c in format_ids}
        raw = call_llm(prompt(units, grammar, vocab, format_ids), batch[0].get("imageUrl") if per_image else None)
        by_id = {str(it.get("id")): it for it in raw.get("items", [])}
        for q in batch:
            s = by_id.get(q["id"])
            if not s:
                skipped += 1
                continue
            body = merge(q, s, {g["id"] for g in grammar}, {v["id"] for v in vocab}, allowed, part in ("P1", "P2"))
            if not body:
                continue
            if args.dry_run:
                print(f"   {q['code'] or label}: {json.dumps(body, ensure_ascii=False)[:220]}")
            else:
                r = httpx.patch(
                    f"{CONTENT}/questions/internal/{q['id']}/labels", json=body, headers=HEADERS, timeout=30
                )
                r.raise_for_status()
            done += 1
        print(f"[{i}/{len(todo)}] {label}: {len(batch)} câu", flush=True)
        if i < len(todo):
            time.sleep(args.sleep)

    print(f"Xong: {'đề xuất' if args.dry_run else 'đã ghi'} {done} câu, AI bỏ sót {skipped} câu (chạy lại để bù).")


if __name__ == "__main__":
    main()
