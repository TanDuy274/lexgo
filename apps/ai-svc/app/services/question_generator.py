"""
Core service sinh câu hỏi TOEIC bằng LLM.

Luồng:
1. Build system prompt + few-shot examples (lấy từ content-svc)
2. Gọi LLM với structured output (JSON schema + json_object mode)
3. Validate output bằng Pydantic (retry tối đa MAX_RETRIES lần nếu fail)
4. Resolve topic codes → IDs (tra DB qua content-svc API)
5. Trả về list payload sẵn sàng để batch insert vào content-svc

Dữ liệu thực tế từ DB (đã verify qua MCP postgres tool):
  Parts:      P1=1, P2=2, P3=3, P4=4, P5=5, P6=6, P7=7
  QuestionType: single=1, group=2, fill-blank=3
  PassageType:  conversation=1, article=2, monologue=3, email=4,
                notice=5, advertisement=6, form=7, talk=8, text=9
  GrammarTopic codes: tense, part-of-speech, conjunction, agreement,
                       relative-clause, conditional, passive, comparison, modal, inversion
  VocabTopic codes:   business, office, finance, travel, health,
                      technology, marketing, hr, logistics, legal, environment, dining
"""
from __future__ import annotations

import asyncio
import json
import logging
import re
from typing import Optional, Callable

from app.core.llm_client import llm_client
from app.schemas.generation import (
    GenerateQuestionRequest,
    GenerationOutputLLM,
    PassageWithQuestionsLLM,
)
from app.services.content_client import content_client
from app.services.tts_service import generate_audio_from_text, generate_audio_with_pauses, generate_dialogue_audio

logger = logging.getLogger(__name__)

MAX_RETRIES = 4

# ---------------------------------------------------------------------------
# Part classification
# ---------------------------------------------------------------------------

# Parts sinh passage + câu hỏi con
PASSAGE_PARTS = {"P3", "P4", "P6", "P7"}
# Parts sinh câu hỏi độc lập (không có passage)
QUESTION_ONLY_PARTS = {"P1", "P2", "P5"}

# ---------------------------------------------------------------------------
# Mapping Part code → question_type_id (khớp với DB thực tế)
# ---------------------------------------------------------------------------

_PART_QUESTION_TYPE: dict[str, int] = {
    "P1": 1,   # single
    "P2": 1,   # single
    "P3": 2,   # group (câu hỏi thuộc passage hội thoại)
    "P4": 2,   # group (câu hỏi thuộc passage độc thoại)
    "P5": 3,   # fill-blank
    "P6": 2,   # group (câu hỏi thuộc đoạn text completion)
    "P7": 2,   # group (câu hỏi thuộc đoạn đọc hiểu)
}

# Mapping passage_type code → type_id (từ DB: passage_types)
_PASSAGE_TYPE_ID: dict[str, int] = {
    "conversation": 1,
    "article":      2,
    "monologue":    3,
    "email":        4,
    "notice":       5,
    "advertisement":6,
    "form":         7,
    "talk":         8,
    "text":         9,
}

# ---------------------------------------------------------------------------
# System Prompt Templates theo Part
# ---------------------------------------------------------------------------

_BASE_SYSTEM = """\
Bạn là chuyên gia ra đề thi TOEIC theo chuẩn ETS.
Nhiệm vụ: sinh câu hỏi TOEIC {part_code} đúng chuẩn, phục vụ luyện thi.

QUY TẮC BẮT BUỘC:
- Mỗi câu chỉ có ĐÚNG 1 đáp án đúng (is_correct=true), các lựa chọn còn lại là nhiễu hợp lý.
- Ngôn ngữ câu hỏi (content): tiếng Anh chuẩn. Dịch nghĩa câu hỏi (translation): tiếng Việt.
- Giải thích (explanation) bằng tiếng Việt phải CỰC KỲ CHI TIẾT và RÕ RÀNG. Bạn phải sử dụng dấu chấm tròn (•) hoặc dấu hoa thị (*) ở đầu mỗi ý để phân tách các ý, KHÔNG được sử dụng gạch nối ngang (-).
- Phải có phần giải thích chi tiết vì sao đáp án đúng lại đúng (ngữ pháp/ngữ cảnh) VÀ phân tích cụ thể vì sao TỪNG đáp án sai lại sai. Giải thích phải theo đúng thứ tự (A), (B), (C), (D).
- Bạn nên làm nổi bật (in đậm) các từ khóa quan trọng hoặc đáp án bằng cách bọc chúng trong cặp dấu `**` (ví dụ: `**Đáp án đúng là (B)**`).
- BẠN PHẢI NGẪU NHIÊN HÓA VỊ TRÍ ĐÁP ÁN ĐÚNG. Nghĩa là đáp án đúng không được luôn nằm ở (A), mà có thể là (A), (B), (C) hoặc (D) một cách ngẫu nhiên.
- Bối cảnh phù hợp TOEIC: văn phòng / kinh doanh / du lịch công tác.
- Tên người trong câu hỏi: dùng tên nước ngoài (Thomas, Sarah, David, Jennifer, Michael...).
- KHÔNG sao chép câu hỏi từ ví dụ đã cho — chỉ học phong cách và format.
- Đối với grammar_topic_codes, CHỈ sử dụng các code sau (nếu có): tense, part-of-speech, conjunction, agreement, relative-clause, conditional, passive, comparison, modal, inversion.
- Đối với vocab_topic_codes, CHỈ sử dụng các code sau (nếu có): business, office, finance, travel, health, technology, marketing, hr, logistics, legal, environment, dining.
- Đối với question_format_codes, CHỈ sử dụng các code sau (nếu có): grammar, vocabulary, main-idea, detail, inference, vocabulary-in-context, not-true, implied-meaning, sentence-insertion, cross-reference, graphic.
- Độ khó yêu cầu: {difficulty}.
- Số lượng cần sinh: {count}.
{topic_hint}

OUTPUT FORMAT: Trả về JSON hợp lệ theo schema dưới đây, KHÔNG thêm bất kỳ text nào ngoài JSON.
{schema}
"""

_PART_HINTS: dict[str, str] = {
    "P5": """\
PART 5 — Incomplete Sentences (Điền từ vào chỗ trống trong câu đơn):
- Mỗi câu là 1 câu đơn hoàn chỉnh với đúng 1 chỗ trống biểu diễn bằng 7 dấu gạch ngang "-------".
- Test ngữ pháp (verb form, preposition, pronoun, conjunction) hoặc từ vựng đồng nghĩa/trái nghĩa.
- Mỗi item trong "items" là 1 câu hỏi độc lập: passage_content=null, passage_type_code=null, transcript=null.
- questions chỉ có 1 phần tử cho mỗi item, có đúng 4 choices.
- Trong trường `choices`, KHÔNG BAO GỒM các tiền tố "A.", "B.", "A)", "B)" vào `content`. Chỉ ghi nội dung đáp án.
- Trong trường `translation`, hãy dịch TOÀN BỘ CÂU SAU KHI ĐÃ ĐIỀN ĐÁP ÁN ĐÚNG (không dịch câu có chứa chỗ trống).
- Ví dụ câu hỏi: "The consultant offered an ------- assessment of the company's export potential."
  → choices: A) object, B) objective (đúng), C) objectively, D) objection""",

    "P6": """\
PART 6 — Text Completion (Hoàn thành đoạn văn):
- Mỗi item gồm 1 đoạn văn ngắn (~150-200 từ) có số chỗ trống "____N____" (N=số thứ tự) BẰNG ĐÚNG với số lượng câu hỏi được yêu cầu.
- Đoạn văn phải là văn bản hoàn chỉnh và tự nhiên (email, notice, memo, announcement...).
- Số lượng câu hỏi trong "questions" phải tương ứng lần lượt với các chỗ trống.
- passage_type_code phải là một trong: email | notice | article | advertisement | form | text.
- Câu hỏi cuối thường yêu cầu chọn câu hoàn chỉnh phù hợp ngữ cảnh (nếu có đủ số lượng câu hỏi).
- Không cần transcript (audio = null với P6).
- Trong trường `translation` của passage (nếu có), phải dịch TOÀN BỘ đoạn văn sang tiếng Việt.""",

    "P7": """\
PART 7 — Reading Comprehension (Đọc hiểu):
- Mỗi item gồm 1 đoạn văn đọc hiểu (200-350 từ) và kèm theo ĐÚNG SỐ LƯỢNG CÂU HỎI ĐƯỢC YÊU CẦU.
- Đoạn văn phải chứa đủ thông tin để trả lời các câu hỏi (không mơ hồ, không suy diễn quá).
- passage_type_code phải là một trong: email | article | advertisement | notice | form | text.
- Loại câu hỏi: main idea, detail, inference, vocabulary in context, purpose, not-stated.
- Không cần transcript (audio = null với P7).
- Trong trường `translation` của passage, phải dịch TOÀN BỘ đoạn văn sang tiếng Việt.""",

    "P3": """\
PART 3 — Conversations (Hội thoại):
- Mỗi item là 1 đoạn hội thoại (2-3 người, ~8-12 lượt thoại) và kèm theo ĐÚNG SỐ LƯỢNG CÂU HỎI ĐƯỢC YÊU CẦU.
- Toàn bộ script hội thoại ghi vào trường "transcript" (dùng để convert sang audio TTS sau).
- Format transcript: "Man: [câu thoại]\nWoman: [câu thoại]\nMan: [câu thoại]..." (dùng Man/Woman).
- passage_content=null, passage_type_code="conversation".
- Câu hỏi hỏi về nội dung hội thoại: điều gì đang xảy ra, người nói đề xuất gì, họ sẽ làm gì...
- Trong trường `translation` của passage, phải dịch TOÀN BỘ nội dung đoạn hội thoại (transcript) sang tiếng Việt.""",

    "P4": """\
PART 4 — Short Talks (Độc thoại ngắn):
- Mỗi item là 1 đoạn độc thoại (~100-130 từ: announcement, recorded message, advertisement) và kèm theo ĐÚNG SỐ LƯỢNG CÂU HỎI ĐƯỢC YÊU CẦU.
- Toàn bộ script ghi vào "transcript" (dùng TTS sau).
- Format transcript: "[nội dung nói liên tục, 1 giọng]".
- passage_content=null, passage_type_code phải là một trong: "monologue" | "talk" | "advertisement".
- Câu hỏi hỏi về mục đích, chi tiết, hoặc suy luận từ đoạn nói.
- Trong trường `translation` của passage, phải dịch TOÀN BỘ nội dung đoạn độc thoại (transcript) sang tiếng Việt.""",

    "P2": """\
PART 2 — Question-Response (Hỏi đáp ngắn):
- Mỗi item là 1 câu hỏi ngắn + 3 câu trả lời (A/B/C) — CHỈ 3 choices, KHÔNG phải 4.
- Nội dung/Script câu hỏi ghi trực tiếp vào trường "content" của câu hỏi (để chuyển thành Audio sau).
- KHÔNG dùng passage (bỏ trống passage_content, transcript, passage_type_code).
- Chỉ có 1 đáp án đúng và 2 nhiễu hợp lý (vị trí đáp án đúng ngẫu nhiên trong A, B, C).
- Tuyệt đối KHÔNG lặp lại A/B/C ở đầu trường 'content' của choices.""",

    "P1": """\
PART 1 — Photographs (Mô tả ảnh):
- Mỗi item mô tả 1 bức ảnh với 4 câu tiếng Anh — chọn câu mô tả ĐÚNG nhất.
- Nội dung mô tả (script) ghi trực tiếp vào trường "content" của câu hỏi (để chuyển thành Audio sau).
- KHÔNG dùng passage (bỏ trống passage_content, transcript, passage_type_code).
- 4 choices: 1 đúng (mô tả chính xác) và 3 nhiễu (vị trí đáp án đúng ngẫu nhiên).
- Câu mô tả đúng thường dùng "present continuous" (is/are + V-ing).
- Tuyệt đối KHÔNG lặp lại A/B/C/D ở đầu trường 'content' của choices.""",
}


def _build_topic_hint(
    grammar_topic_ids: list[int],
    vocab_topic_ids: list[int],
) -> str:
    if not grammar_topic_ids and not vocab_topic_ids:
        return ""
    parts: list[str] = []
    if grammar_topic_ids:
        parts.append(f"- Ưu tiên kiểm tra ngữ pháp liên quan đến topic IDs: {grammar_topic_ids}")
    if vocab_topic_ids:
        parts.append(f"- Ưu tiên từ vựng liên quan đến topic IDs: {vocab_topic_ids}")
    return "\n".join(parts)


def _format_few_shot(examples: list[dict]) -> str:
    """Format few-shot examples từ content-svc API response (camelCase) thành text prompt."""
    if not examples:
        return ""
    lines = [
        "\n--- VÍ DỤ CÂU HỎI THẬT TỪ NGÂN HÀNG (học phong cách, KHÔNG được copy) ---"
    ]
    for i, q in enumerate(examples, 1):
        lines.append(f"\n[Ví dụ {i}]")
        lines.append(f"Câu hỏi: {q.get('content', '')}")
        choices = q.get("choices", [])
        for c in choices:
            # API trả về camelCase (isCorrect) hoặc snake_case (is_correct)
            is_correct = c.get("isCorrect", c.get("is_correct", False))
            mark = "✓" if is_correct else " "
            lines.append(f"  [{mark}] {c.get('label', '')}: {c.get('content', '')}")
        if q.get("explanation"):
            # Cắt ngắn explanation nếu quá dài để không chiếm quá nhiều token
            expl = q["explanation"][:200] + "..." if len(q.get("explanation", "")) > 200 else q["explanation"]
            lines.append(f"Giải thích: {expl}")
    lines.append("--- KẾT THÚC VÍ DỤ ---")
    return "\n".join(lines)


async def _generate_chunk(
    system_prompt: str, 
    user_prompt: str, 
    part_code: str, 
    check_cancel: Optional[Callable[[], bool]],
    image_url: Optional[str] = None
) -> GenerationOutputLLM:
    if check_cancel and check_cancel():
        raise asyncio.CancelledError("Job cancelled by user")

    last_error: Optional[Exception] = None
    for attempt in range(1, MAX_RETRIES + 2):
        try:
            if check_cancel and check_cancel():
                raise asyncio.CancelledError("Job cancelled by user")
                
            raw = await asyncio.to_thread(llm_client.generate_json, system_prompt, user_prompt, image_url)
            
            if check_cancel and check_cancel():
                raise asyncio.CancelledError("Job cancelled by user mid-flight")

            parsed = GenerationOutputLLM.model_validate_json(raw)
            _validate_correct_answers(parsed, part_code)
            logger.info("[_generate_chunk] Thành công sau %d lần thử", attempt)
            return parsed
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            last_error = exc
            exc_str = str(exc).lower()
            if "429" in exc_str or "quota" in exc_str or "rate limit" in exc_str or "resource_exhausted" in exc_str:
                sleep_time = 15 * attempt  # Exponential/Linear backoff
                logger.warning(
                    "[_generate_chunk] Bị Rate Limit (429) ở lần thử %d/%d, chờ %ds rồi thử lại: %s",
                    attempt, MAX_RETRIES + 1, sleep_time, exc,
                )
                if check_cancel and check_cancel():
                    raise asyncio.CancelledError("Job cancelled by user during rate limit wait")
                await asyncio.sleep(sleep_time)
                continue

            logger.warning(
                "[_generate_chunk] Lần thử %d/%d thất bại: %s",
                attempt, MAX_RETRIES + 1, exc,
            )

    raise ValueError(f"LLM không sinh đúng format sau {MAX_RETRIES + 1} lần thử: {last_error}")


# ---------------------------------------------------------------------------
# Main generation function
# ---------------------------------------------------------------------------

async def generate_questions(
    request: GenerateQuestionRequest,
    check_cancel: Optional[Callable[[], bool]] = None
) -> list[dict]:
    """
    Sinh câu hỏi theo request (sử dụng Concurrent Chunking) 
    và trả về list dict sẵn sàng batch insert vào content-svc.
    Raise ValueError nếu LLM không trả về đúng format.
    Raise asyncio.CancelledError nếu user hủy job.
    """
    part_code = request.part_code.upper()
    part_hint = _PART_HINTS.get(part_code, "")

    # 1. Lấy few-shot examples từ content-svc (chỉ approved, cùng part)
    few_shot_examples = await content_client.get_few_shot_questions(
        part_id=request.part_id,
        difficulty=request.difficulty,
        limit=3,
    )

    topic_hint = _build_topic_hint(request.grammar_topic_ids, request.vocab_topic_ids)
    few_shot_text = _format_few_shot(few_shot_examples)

    # 2. Tính toán các lô (chunk)
    schema_json = json.dumps(GenerationOutputLLM.model_json_schema(), ensure_ascii=False)

    # Chunk strategy: passage parts sinh 1 passage/chunk, question parts sinh CHUNK_SIZE câu/chunk
    if part_code in PASSAGE_PARTS:
        # Mỗi chunk = 1 passage (với N câu hỏi con)
        # count = số passage cần sinh
        qpp = request.questions_per_passage
        chunks = [qpp] * request.count   # mỗi phần tử = số câu hỏi trong 1 passage
    else:
        # Question-only parts: chunk theo số câu hỏi, tối đa 5/chunk
        CHUNK_SIZE = 5
        total = request.count
        chunks = []
        while total > 0:
            c = min(total, CHUNK_SIZE)
            chunks.append(c)
            total -= c

    tasks = []
    for c in chunks:
        # Build prompt for each chunk
        is_passage = part_code in PASSAGE_PARTS
        
        # Với passage part, mỗi chunk LLM chỉ sinh 1 passage, và 'c' là số câu hỏi trong passage đó.
        # Với question part, 'c' là số lượng câu hỏi độc lập.
        count_str = f"1 đoạn văn (passage) kèm theo đúng {c} câu hỏi con" if is_passage else f"{c} câu hỏi độc lập"
        part_hint = _PART_HINTS.get(part_code, "")
        if part_code == "P7" and hasattr(request, "passage_format"):
            if request.passage_format == "double":
                part_hint = part_hint.replace(
                    "- Mỗi item gồm 1 đoạn văn đọc hiểu",
                    "- Mỗi item BẮT BUỘC LÀ 1 BỘ ĐOẠN KÉP (Double Passage) gồm đúng 2 văn bản riêng biệt bằng Tiếng Anh nhưng có liên quan mật thiết với nhau (ví dụ: một email phàn nàn và một thư phản hồi). Bạn phải kết nối chúng thành 1 khối text duy nhất trong trường passage_content VÀ trường translation, sử dụng BẮT BUỘC chuỗi `<hr class=\"passage-divider\" />` để phân tách giữa 2 văn bản ở CẢ HAI TRƯỜNG. Bạn vẫn nên dùng tiêu đề Markdown ở đầu mỗi văn bản (ví dụ: ### Email\\nNội dung 1\\n<hr class=\"passage-divider\" />\\n### Article\\nNội dung 2). Tuyệt đối không dùng tiếng Việt trong passage_content. Phải có ít nhất 1 câu hỏi yêu cầu kỹ năng suy luận chéo."
                )
            elif request.passage_format == "triple":
                part_hint = part_hint.replace(
                    "- Mỗi item gồm 1 đoạn văn đọc hiểu",
                    "- Mỗi item BẮT BUỘC LÀ 1 BỘ ĐOẠN BA (Triple Passage) gồm đúng 3 văn bản riêng biệt bằng Tiếng Anh nhưng có liên quan mật thiết với nhau. Bạn phải kết nối chúng thành 1 khối text duy nhất trong trường passage_content VÀ trường translation, sử dụng BẮT BUỘC chuỗi `<hr class=\"passage-divider\" />` để phân tách giữa các văn bản ở CẢ HAI TRƯỜNG (ví dụ: ### Email\\nNội dung 1\\n<hr class=\"passage-divider\" />\\n### Notice\\nNội dung 2\\n<hr class=\"passage-divider\" />\\n### Form\\nNội dung 3). Tuyệt đối không dùng tiếng Việt trong passage_content. Phải có ít nhất 2 câu hỏi yêu cầu kỹ năng suy luận chéo."
                )

        system_prompt = (
            _BASE_SYSTEM.format(
                part_code=part_code,
                difficulty=request.difficulty,
                count=count_str,
                topic_hint=topic_hint,
                schema=schema_json,
            )
            + f"\n{part_hint}"
            + few_shot_text
        )

        user_prompt = (
            f"Hãy sinh {count_str} cho TOEIC {part_code}, độ khó '{request.difficulty}'."
        )
        if is_passage and request.passage_type_id:
            pt_code = next((code for code, tid in _PASSAGE_TYPE_ID.items() if tid == request.passage_type_id), None)
            if pt_code:
                user_prompt += f"\n- LOẠI ĐOẠN VĂN (PASSAGE TYPE) BẮT BUỘC: {pt_code.upper()}."

        if request.style_notes:
            user_prompt += f"\nGhi chú thêm: {request.style_notes}"

        image_url = request.image_config.image_url if request.image_config.enabled else None
        tasks.append(_generate_chunk(system_prompt, user_prompt, part_code, check_cancel, image_url=image_url))

    # 3. Gọi LLM song song (concurrent execution) nhưng giới hạn concurrency để tránh Rate Limit
    sem = asyncio.Semaphore(1)  # Giảm xuống 1 để tránh lỗi Quota 15 RPM của bản Free

    async def _bounded_generate(t):
        async with sem:
            await asyncio.sleep(3) # Nghỉ 3s giữa các request để đảm bảo an toàn Rate Limit
            return await t
            
    bounded_tasks = [_bounded_generate(t) for t in tasks]
    
    logger.info("[generate_questions] Bắt đầu sinh %d câu hỏi (chia làm %d chunks)", request.count, len(chunks))
    chunk_results = await asyncio.gather(*bounded_tasks)

    # 4. Gộp kết quả
    merged_items = []
    for r in chunk_results:
        merged_items.extend(r.items)

    merged_output = GenerationOutputLLM(items=merged_items)

    # 5. Chuyển output LLM → payload cho content-svc batch insert
    return await _build_content_svc_payload(merged_output, request)


def _validate_correct_answers(output: GenerationOutputLLM, part_code: str) -> None:
    """Đảm bảo các quy tắc khắt khe về format câu hỏi (đáp án, số lượng choice, chỗ trống)."""
    for item in output.items:
        for q in item.questions:
            correct_count = sum(1 for c in q.choices if c.is_correct)
            if correct_count != 1:
                raise ValueError(
                    f"Câu hỏi '{q.content[:60]}' có {correct_count} đáp án đúng — phải đúng 1."
                )

            expected_choices = 3 if part_code == "P2" else 4
            if len(q.choices) != expected_choices:
                raise ValueError(
                    f"Câu hỏi '{q.content[:60]}' có {len(q.choices)} đáp án — Part {part_code} yêu cầu đúng {expected_choices} đáp án."
                )

            if part_code == "P5" and "-------" not in q.content:
                raise ValueError(
                    f"Câu hỏi P5 '{q.content[:60]}' KHÔNG CÓ chỗ trống '-------'."
                )


async def _build_content_svc_payload(
    output: GenerationOutputLLM,
    request: GenerateQuestionRequest,
) -> list[dict]:
    """
    Chuyển GenerationOutputLLM → list[dict] phù hợp với
    BatchCreateQuestionDto của content-svc.

    Mỗi dict trong list tương ứng với 1 câu hỏi. Nếu câu hỏi có passage (P6/P7/P3/P4),
    payload chứa thêm key "passage" để content-svc tạo passage trước rồi gán passage_id.
    """
    part_code = request.part_code.upper()
    question_type_id = _PART_QUESTION_TYPE.get(part_code, 1)
    result: list[dict] = []

    for item_idx, item in enumerate(output.items):
        # Resolve grammar topic codes → IDs song song
        grammar_ids: list[int] = []
        for code in _collect_unique_codes(item, "grammar"):
            tid = await content_client.get_grammar_topic_id_by_code(code)
            if tid:
                grammar_ids.append(tid)
        # Fallback: dùng IDs từ request nếu không resolve được code
        if not grammar_ids:
            grammar_ids = request.grammar_topic_ids

        vocab_ids: list[int] = []
        for code in _collect_unique_codes(item, "vocab"):
            tid = await content_client.get_vocab_topic_id_by_code(code)
            if tid:
                vocab_ids.append(tid)
        if not vocab_ids:
            vocab_ids = request.vocab_topic_ids

        # Build passage payload (nếu có)
        passage_payload: Optional[dict] = None
        # passageGroupKey để content-svc tạo 1 passage, share cho các câu cùng nhóm
        passage_group_key: Optional[str] = None

        if item.passage_content or item.transcript:
            passage_type_id = _PASSAGE_TYPE_ID.get(item.passage_type_code or "", 9)  # default: "text"=9
            if part_code == "P7" and getattr(request, "passage_format", "single") in ["double", "triple"]:
                passage_type_id = None
            
            passage_group_key = f"item-{item_idx}"   # unique per LLM output item
            
            audio_url = None
            if request.audio_config.enabled and item.transcript:
                if request.part_code == "P3":
                    # Part 3: Hội thoại nhiều người, dùng logic parse speaker
                    audio_url = await generate_dialogue_audio(item.transcript, folder="passages")
                else:
                    # Part 4 (và các part khác): Đọc bình thường 1 giọng
                    voice = request.audio_config.voice_male or "en-US-GuyNeural"
                    audio_url = await generate_audio_from_text(item.transcript, voice=voice, folder="passages")

            passage_payload = {
                "content": item.passage_content,
                "typeId": passage_type_id,
                "format": getattr(request, "passage_format", None) if part_code == "P7" else None,
                "transcript": item.transcript,
                "translation": item.translation,
                "audioUrl": audio_url,
                "imageUrl": request.image_config.image_url if request.image_config.enabled else None,
                "partId": request.part_id,
            }
            if part_code == "P3":
                # Đề chuẩn yêu cầu khai báo 2 hoặc 3 người nói (kiểm tra trước khi duyệt / publish)
                passage_payload["speakerCount"] = _count_speakers(item.transcript)
        for q in item.questions:
            # Gán nhãn A, B, C, D cho các lựa chọn (AI đã tự ngẫu nhiên hóa đáp án đúng)
            if q.choices:
                labels = ['A', 'B', 'C', 'D']
                for idx, c in enumerate(q.choices):
                    if idx < len(labels):
                        c.label = labels[idx]

            format_ids: list[int] = []
            for code in q.question_format_codes:
                fid = await content_client.get_question_format_id_by_code(code)
                if fid:
                    format_ids.append(fid)
            if not format_ids:
                format_ids = request.question_format_ids
            if part_code == "P6" and _is_sentence_insertion(q.choices):
                fid = await content_client.get_question_format_id_by_code("sentence-insertion")
                if fid and fid not in format_ids:
                    format_ids = [*format_ids, fid]

            question_audio_url = None
            if request.audio_config.enabled and request.part_code in ["P1", "P2", "P3", "P4"]:
                spoken_parts = []
                
                # Part 2, 3, 4: đọc nội dung câu hỏi
                if request.part_code in ["P2", "P3", "P4"] and q.content:
                    spoken_parts.append(q.content)
                    
                # Part 1: thêm câu mào đầu
                if request.part_code == "P1":
                    spoken_parts.insert(0, "Look at the picture.")
                    
                # Part 1, 2: đọc các đáp án A, B, C, D
                if request.part_code in ["P1", "P2"]:
                    for choice in q.choices:
                        # Clean label just in case LLM prepends it to content despite instructions
                        clean_content = choice.content
                        if clean_content.startswith(f"{choice.label}. ") or clean_content.startswith(f"{choice.label}) "):
                            clean_content = clean_content[3:]
                        spoken_parts.append(f"{choice.label}. . . . {clean_content}")
                
                if spoken_parts:
                    voice = request.audio_config.voice_female or "en-US-JennyNeural"
                    if len(spoken_parts) == 1:
                        # Nếu chỉ đọc mỗi câu hỏi (Part 3, 4) thì không cần ghép pydub
                        question_audio_url = await generate_audio_from_text(spoken_parts[0], voice=voice, folder="questions")
                    else:
                        question_audio_url = await generate_audio_with_pauses(spoken_parts, pause_ms=1500, voice=voice, folder="questions")

            payload: dict = {
                "partId": request.part_id,
                "questionTypeId": question_type_id,
                "content": q.content,
                "difficulty": q.difficulty or request.difficulty,
                "explanation": q.explanation,
                "translation": q.translation,
                "audioUrl": question_audio_url,
                "imageUrl": request.image_config.image_url if (request.image_config.enabled and not passage_payload) else None,
                "isAiGenerated": True,
                "choices": [
                    {
                        "label": c.label,
                        "content": c.content,
                        "isCorrect": c.is_correct,
                    }
                    for c in q.choices
                ],
                "grammarTopicIds": grammar_ids,
                "vocabTopicIds": vocab_ids,
                "questionFormatIds": format_ids,
            }
            # Đính kèm passage info + groupKey để content-svc share đúng 1 passage
            if passage_payload:
                payload["passage"] = passage_payload
                payload["passageGroupKey"] = passage_group_key

            result.append(payload)

    return result


# "Man: ...", "Woman 2: ..." ở đầu dòng transcript hội thoại
_SPEAKER_RE = re.compile(r"^\s*([A-Za-z][A-Za-z .]{0,19}?\s*\d?)\s*:", re.MULTILINE)


def _count_speakers(transcript: Optional[str]) -> Optional[int]:
    """Số người nói trong hội thoại Part 3 (đề chuẩn: 2 hoặc 3); đếm được ngoài khoảng đó thì None."""
    names = {m.strip().lower() for m in _SPEAKER_RE.findall(transcript or "")}
    return len(names) if 2 <= len(names) <= 3 else None


def _is_sentence_insertion(choices) -> bool:
    """Câu chèn câu Part 6: cả 4 phương án là câu hoàn chỉnh (nhiều từ, có dấu kết câu)."""
    return len(choices) == 4 and all(
        len(c.content.split()) >= 4 and c.content.rstrip().endswith((".", "!", "?")) for c in choices
    )


def _collect_unique_codes(
    item: PassageWithQuestionsLLM, topic_type: str
) -> list[str]:
    """Thu thập tất cả topic codes từ tất cả questions trong 1 item (de-dup)."""
    seen: set[str] = set()
    for q in item.questions:
        codes = (
            q.grammar_topic_codes if topic_type == "grammar" else q.vocab_topic_codes
        )
        for code in codes:
            if code not in seen:
                seen.add(code)
    return list(seen)
