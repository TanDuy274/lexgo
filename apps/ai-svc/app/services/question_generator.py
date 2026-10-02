"""
Sinh câu hỏi TOEIC bằng LLM cho ngân hàng câu (docs/phan_tich_sinh_bang_ai.md, docs/api-contracts/ai-generation.md).

Luồng một lô:
1. Khuôn sinh (item model) theo Part: phần cố định theo chuẩn đề + phần được thay (chủ đề, độ khó, dạng câu)
   + câu mẫu tự soạn (không lấy dữ liệu ETS làm mẫu).
2. Gọi LLM (JSON mode). Chỉ sinh lại khi output sai định dạng; câu sai quy tắc thì LOẠI kèm lý do.
3. Xáo đáp án, gắn nhãn chủ đề theo TỪNG câu (không lấy chủ đề trong form làm nhãn thay).
4. Giải thích qua RAG có nguồn (câu lẻ), audio TTS cho Part 1–4.
5. Kiểm trùng bằng embedding với ngân hàng và trong lô.
6. Trả payload cho content-svc /questions/batch (gửi MÃ loại câu / loại đoạn văn, không gửi id: id khác nhau giữa các máy).

Giai đoạn 1 làm lại câu lẻ P5 → P2 → P1. Nhóm câu P3/P4/P6/P7 giữ khuôn cũ, làm lại ở giai đoạn 2.
"""
from __future__ import annotations

import asyncio
import json
import logging
import math
import random
import re
from dataclasses import dataclass, field
from typing import Callable, Optional

from app.core.llm_client import llm_client
from app.schemas.generation import (
    GenerateQuestionRequest,
    GenerationOutputLLM,
    PassageWithQuestionsLLM,
    QuestionLLM,
)
from app.services.content_client import content_client
from app.services.explainer import explain_with_rag, with_sources
from app.services.tts_service import generate_audio_from_text, generate_audio_with_pauses, generate_dialogue_audio

logger = logging.getLogger(__name__)

MAX_RETRIES = 4
PASSAGE_PARTS = {"P3", "P4", "P6", "P7"}
QUESTION_ONLY_PARTS = {"P1", "P2", "P5"}
LISTENING_PARTS = {"P1", "P2", "P3", "P4"}

# Mã loại câu (content-svc question_types.code); id khác nhau giữa các máy nên gửi mã
_PART_QUESTION_TYPE_CODE = {"P1": "single", "P2": "single", "P5": "fill-blank"}  # còn lại: group
_CHOICES = {"P2": 3}  # còn lại: 4

# Kiểm trùng (độ giống cosine của embedding): từ DUP_REJECT trở lên thì loại, từ DUP_FLAG thì để người duyệt xem
DUP_REJECT = 0.92
DUP_FLAG = 0.85

_NUMBERING_RE = re.compile(r"\b(questions?\s+\d+|number\s+\d+)\b", re.IGNORECASE)
_LABEL_PREFIX_RE = re.compile(r"^\s*\(?[A-D][.)]\s+")
# Ảnh Part 1 in đen trắng như đề thật: câu mô tả không được dựa vào màu
_COLOR_RE = re.compile(r"\b(red|blue|green|yellow|purple|pink|colou?rful|colou?red)\b", re.IGNORECASE)


@dataclass
class GenerationResult:
    """Kết quả một lô: payload để lưu, câu bị loại, câu nghi trùng (theo vị trí trong payload), số lượt LLM."""
    payloads: list[dict] = field(default_factory=list)
    rejected: list[dict] = field(default_factory=list)
    flagged: dict[int, dict] = field(default_factory=dict)
    llm_calls: int = 0
    models: set[str] = field(default_factory=set)


# ---------------------------------------------------------------------------
# Khuôn sinh (item model)
# ---------------------------------------------------------------------------

_BASE_SYSTEM = """\
Bạn là người ra đề TOEIC Listening & Reading. Nhiệm vụ: viết câu hỏi {part_code} MỚI theo đúng khuôn dưới đây.

QUY TẮC CHUNG:
- Mỗi câu ĐÚNG 1 đáp án đúng (is_correct=true); các phương án còn lại là nhiễu hợp lý nhưng chắc chắn sai.
- Các phương án không được trùng nhau. Không ghi nhãn "A." "(B)" ở đầu nội dung phương án.
- Không ghi số câu ("Question 5", "Number 7") trong nội dung.
- Bối cảnh công việc, văn phòng, kinh doanh, dịch vụ, du lịch công tác. Không nội dung nhạy cảm, định kiến.
- Tên người đa dạng quốc tịch, không lặp giữa các câu.
- KHÔNG chép câu mẫu; chỉ học khuôn và mức độ.
- Độ khó yêu cầu: {difficulty}. Gán trường difficulty đúng mức bạn thực sự viết (easy | medium | hard).
- grammar_topic_codes CHỈ dùng các mã: {grammar_codes}.
- vocab_topic_codes CHỈ dùng các mã: {vocab_codes}.
- question_format_codes CHỈ dùng các mã: grammar, vocabulary, main-idea, detail, inference, vocabulary-in-context, \
not-true, implied-meaning, sentence-insertion, cross-reference, graphic.
- translation: tiếng Việt. explanation: {explanation_rule}
- Số lượng cần sinh: {count}.

OUTPUT: chỉ một JSON hợp lệ theo schema, không thêm chữ nào khác.
{schema}
"""

_DIFFICULTY_GUIDE = {
    "easy": "easy = từ vựng thông dụng, câu ngắn, đáp án đúng nhận ra ngay khi nắm quy tắc cơ bản.",
    "medium": "medium = câu dài vừa, nhiễu cùng họ từ / cùng chức năng, phải đọc cả câu mới chọn được.",
    "hard": "hard = câu dài, cấu trúc phức (mệnh đề, đảo ngữ…), từ vựng học thuật / kinh doanh, nhiễu rất gần nghĩa.",
}

_PART_HINTS: dict[str, str] = {
    "P5": """\
KHUÔN PART 5 · Incomplete Sentences:
- Mỗi item là 1 câu độc lập, 1 câu hỏi: passage_content = null, passage_type_code = null, transcript = null.
- content = 1 câu hoàn chỉnh có đúng 1 chỗ trống viết bằng 7 dấu gạch ngang "-------".
- 4 phương án, mỗi phương án là 1 từ hoặc cụm ngắn điền vào chỗ trống.
- translation = bản dịch CÂU ĐÃ ĐIỀN đáp án đúng.
{format_rule}""",
    "P2": """\
KHUÔN PART 2 · Question-Response:
- Mỗi item là 1 câu hỏi / câu nói ngắn (content) + ĐÚNG 3 phản hồi (choices). Không passage, không transcript.
- Phân bố dạng: câu hỏi WH- (where, when, who, why, how), Yes/No, câu hỏi lựa chọn (A or B), lời đề nghị / yêu cầu,
  câu trần thuật. Phản hồi đúng có thể gián tiếp (vd. "Let me check the schedule.").
- Nhiễu kiểu TOEIC: lặp lại từ / từ đồng âm trong câu hỏi, trả lời sai loại câu hỏi (hỏi When đáp nơi chốn), lạc ý.
- question_format_codes để trống. translation = bản dịch câu hỏi.""",
    "P1": """\
KHUÔN PART 1 · Photographs:
- Có 1 bức ảnh đính kèm. Mỗi item là 1 câu: content = "Look at the picture." (cố định),
  4 phương án là 4 câu mô tả ngắn bằng tiếng Anh, chỉ 1 câu mô tả ĐÚNG những gì thấy trong ảnh.
- Nhiễu: sai hành động, sai vật, sai vị trí, dùng từ có trong ảnh nhưng mô tả sai.
- Câu mô tả người thường dùng hiện tại tiếp diễn; mô tả vật dùng bị động / there is.
- Ảnh hiện ĐEN TRẮNG như đề thật: KHÔNG mô tả màu sắc (red, blue, colorful…) ở bất kỳ phương án nào.
- question_format_codes để trống. translation = bản dịch câu mô tả đúng.""",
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
- Format transcript: "Man: [câu thoại]\\nWoman: [câu thoại]\\nMan: [câu thoại]..." (dùng Man/Woman).
- passage_content=null, passage_type_code="conversation".
- Câu hỏi hỏi về nội dung hội thoại: điều gì đang xảy ra, người nói đề xuất gì, họ sẽ làm gì...
- Trong trường `translation` của passage, phải dịch TOÀN BỘ nội dung đoạn hội thoại (transcript) sang tiếng Việt.""",
    "P4": """\
PART 4 — Short Talks (Độc thoại ngắn):
- Mỗi item là 1 đoạn độc thoại (~100-130 từ: announcement, recorded message, advertisement) và kèm theo ĐÚNG SỐ LƯỢNG CÂU HỎI ĐƯỢC YÊU CẦU.
- Toàn bộ script ghi vào "transcript" (dùng TTS sau).
- Format transcript: "[nội dung nói liên tục, 1 giọng]".
- passage_content=null, passage_type_code phải là một trong: "talk" | "announcement" | "advertisement".
- Câu hỏi hỏi về mục đích, chi tiết, hoặc suy luận từ đoạn nói.
- Trong trường `translation` của passage, phải dịch TOÀN BỘ nội dung đoạn độc thoại (transcript) sang tiếng Việt.""",
}

_P5_FORMAT_RULE = {
    "grammar": """\
- Dạng NGỮ PHÁP: 4 phương án cùng gốc từ hoặc cùng chức năng (vd. efficient / efficiently / efficiency / efficiencies;
  who / whom / whose / which), chỉ 1 phương án đúng ngữ pháp.
- question_format_codes = ["grammar"]. grammar_topic_codes = ĐÚNG 1 mã: chủ điểm mà câu thực sự kiểm tra.""",
    "vocabulary": """\
- Dạng TỪ VỰNG: 4 phương án cùng từ loại, khác nghĩa; chỉ 1 phương án hợp nghĩa và hợp kết hợp từ (collocation).
- question_format_codes = ["vocabulary"]. grammar_topic_codes = []. vocab_topic_codes = 1 mã chủ đề bối cảnh.""",
    None: """\
- Trộn dạng ngữ pháp (question_format_codes = ["grammar"], đúng 1 grammar_topic_code) và từ vựng
  (question_format_codes = ["vocabulary"], grammar_topic_codes = []).""",
}

# Câu mẫu tự soạn (parent item của khuôn), không lấy từ đề ETS
_EXEMPLARS: dict[str, list[str]] = {
    "P5:grammar": [
        'content: "Ms. Okafor asked that the revised budget be sent to her ------- the end of the day."\n'
        '  choices: by ✓ | until | within | since · grammar_topic_codes: ["conjunction"]',
        'content: "The training session was postponed because several staff members were ------- to attend."\n'
        '  choices: unable ✓ | inability | unably | disable · grammar_topic_codes: ["part-of-speech"]',
    ],
    "P5:vocabulary": [
        'content: "Customers who ------- their subscription before May 1 will receive a 10 percent discount."\n'
        '  choices: renew ✓ | resume | restore | remain · vocab_topic_codes: ["marketing"]',
    ],
    "P2": [
        'content: "When will the new printer be delivered?"\n'
        '  choices: Sometime on Thursday. ✓ | It prints in color. | To the second floor.',
        'content: "Would you like me to book the conference room?"\n'
        '  choices: Yes, that would be helpful. ✓ | It has twenty seats. | I booked it last week, didn\'t I?',
    ],
    "P1": [
        'content: "Look at the picture."\n'
        '  choices: A woman is typing on a laptop. ✓ | A woman is closing a window. | Some chairs are stacked. | '
        'A man is answering the phone.',
    ],
}


def _exemplar_text(part_code: str, fmt: Optional[str], db_examples: list[dict]) -> str:
    key = f"P5:{fmt or 'grammar'}" if part_code == "P5" else part_code
    lines = list(_EXEMPLARS.get(key, []))
    if part_code == "P5" and fmt is None:
        lines += _EXEMPLARS["P5:vocabulary"]
    for q in db_examples:  # câu soạn tay đã duyệt (source=manual), nếu có
        choices = " | ".join(
            f"{c.get('content', '')}{' ✓' if c.get('isCorrect', c.get('is_correct')) else ''}" for c in q.get("choices", [])
        )
        lines.append(f'content: "{q.get("content", "")}"\n  choices: {choices}')
    if not lines:
        return ""
    return "\n--- CÂU MẪU (chỉ học khuôn, KHÔNG chép) ---\n" + "\n".join(f"- {l}" for l in lines) + "\n--- HẾT MẪU ---"


async def _topic_hint(request: GenerateQuestionRequest, grammar: list[dict], vocab: list[dict]) -> str:
    g = [t for t in grammar if t["id"] in request.grammar_topic_ids]
    v = [t for t in vocab if t["id"] in request.vocab_topic_ids]
    out = []
    if g:
        out.append("- MỌI câu phải kiểm tra chủ điểm ngữ pháp: "
                   + ", ".join(f"{t['name']} (mã {t['code']})" for t in g) + ".")
    if v:
        out.append("- Bối cảnh / từ vựng thuộc chủ đề: " + ", ".join(f"{t['name']} (mã {t['code']})" for t in v) + ".")
    return "\n".join(out)


# ---------------------------------------------------------------------------
# Gọi LLM
# ---------------------------------------------------------------------------

async def _generate_chunk(
    system_prompt: str,
    user_prompt: str,
    check_cancel: Optional[Callable[[], bool]],
    result: GenerationResult,
    image_url: Optional[str] = None,
    grayscale: bool = False,
) -> GenerationOutputLLM:
    """Gọi LLM tới khi ra JSON đúng schema. Câu sai quy tắc KHÔNG làm gọi lại: kiểm và loại ở bước sau."""
    last_error: Optional[Exception] = None
    for attempt in range(1, MAX_RETRIES + 2):
        if check_cancel and check_cancel():
            raise asyncio.CancelledError("Job cancelled by user")
        try:
            result.llm_calls += 1
            raw = await asyncio.to_thread(llm_client.generate_json, system_prompt, user_prompt, image_url, grayscale)
            result.models.add(llm_client.last_model)
            if check_cancel and check_cancel():
                raise asyncio.CancelledError("Job cancelled by user mid-flight")
            return GenerationOutputLLM.model_validate_json(raw)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            last_error = exc
            msg = str(exc).lower()
            if "429" in msg or "quota" in msg or "rate limit" in msg or "resource_exhausted" in msg:
                wait = 15 * attempt
                logger.warning("[_generate_chunk] Hết lượt / quá tải (lần %d), chờ %ds: %s", attempt, wait, exc)
                await asyncio.sleep(wait)
                continue
            logger.warning("[_generate_chunk] Output sai định dạng (lần %d/%d): %s", attempt, MAX_RETRIES + 1, exc)
    raise ValueError(f"LLM không trả JSON đúng định dạng sau {MAX_RETRIES + 1} lần: {last_error}")


# ---------------------------------------------------------------------------
# Kiểm tra từng câu (trước khi gửi content-svc, nơi bộ kiểm tra chuẩn đề chạy lần nữa)
# ---------------------------------------------------------------------------

def _clean_choice(text: str) -> str:
    return _LABEL_PREFIX_RE.sub("", text or "").strip()


def question_issues(q: QuestionLLM, part_code: str, fmt: Optional[str], grammar_codes: set[str]) -> list[str]:
    issues: list[str] = []
    need = _CHOICES.get(part_code, 4)
    if len(q.choices) != need:
        issues.append(f"Part {part_code[1:]} cần {need} đáp án (có {len(q.choices)}).")
    n_correct = sum(1 for c in q.choices if c.is_correct)
    if n_correct != 1:
        issues.append(f"Phải có đúng 1 đáp án đúng (có {n_correct}).")
    seen: dict[str, str] = {}
    for c in q.choices:
        key = " ".join(_clean_choice(c.content).lower().split())
        if not key:
            issues.append(f"Đáp án ({c.label}) để trống.")
        elif key in seen:
            issues.append(f"Hai đáp án trùng nhau: ({seen[key]}) và ({c.label}).")
        else:
            seen[key] = c.label
    if _NUMBERING_RE.search(q.content or ""):
        issues.append("Nội dung chứa số câu.")
    if part_code == "P5":
        if (q.content or "").count("-------") != 1:
            issues.append("Câu Part 5 cần đúng 1 chỗ trống (-------).")
        is_grammar = "grammar" in q.question_format_codes or (fmt == "grammar")
        if is_grammar and not any(c in grammar_codes for c in q.grammar_topic_codes):
            issues.append("Câu ngữ pháp chưa gắn được chủ điểm ngữ pháp hợp lệ.")
    if part_code == "P1":
        colored = [c.label for c in q.choices if _COLOR_RE.search(c.content or "")]
        if colored:
            issues.append(f"Phương án ({', '.join(colored)}) tả màu sắc, ảnh Part 1 là ảnh đen trắng.")
    return issues


def _preview(q: QuestionLLM, passage: Optional[str] = None) -> str:
    text = q.content or passage or ""
    return text[:140] + ("…" if len(text) > 140 else "")


def embedding_text(passage: Optional[str], content: Optional[str], choices: list[dict]) -> str:
    """Ghép giống content-svc `withoutEmbedding`: 600 ký tự đoạn văn, nội dung câu, các đáp án theo nhãn."""
    opts = " | ".join(f"{c['label']}) {c['content']}" for c in sorted(choices, key=lambda c: c["label"]))
    return "\n".join(x for x in [(passage or "")[:600], content or "", opts] if x)


def _cosine(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    return dot / (na * nb) if na and nb else 0.0


# ---------------------------------------------------------------------------
# Hàm chính
# ---------------------------------------------------------------------------

async def generate_questions(
    request: GenerateQuestionRequest,
    check_cancel: Optional[Callable[[], bool]] = None,
) -> GenerationResult:
    """Sinh một lô. Raise ValueError khi LLM không trả JSON đúng; asyncio.CancelledError khi người dùng hủy."""
    part_code = request.part_code.upper()
    result = GenerationResult()
    if part_code == "P1" and not (request.image_config.enabled and request.image_config.image_url):
        raise ValueError("Part 1 cần ảnh: tải ảnh lên trước khi sinh.")

    grammar = await content_client.get_taxonomy("grammar-topics")
    vocab = await content_client.get_taxonomy("vocab-topics")
    grammar_codes = {t["code"] for t in grammar}
    db_examples = await content_client.get_few_shot_questions(part_id=request.part_id, difficulty=request.difficulty,
                                                              limit=2)
    schema_json = json.dumps(GenerationOutputLLM.model_json_schema(), ensure_ascii=False)
    fmt = request.question_format if part_code == "P5" else None
    use_rag = request.rag_explanation and part_code in QUESTION_ONLY_PARTS

    # Chia lô: nhóm câu = 1 đoạn mỗi lần gọi; câu lẻ = tối đa 5 câu mỗi lần (P1: 1 ảnh = 1 câu)
    if part_code in PASSAGE_PARTS:
        chunks = [request.questions_per_passage] * request.count
    else:
        size = 1 if part_code == "P1" else 5
        chunks = [min(size, request.count - i) for i in range(0, request.count, size)]

    part_hint = _PART_HINTS.get(part_code, "")
    if part_code == "P5":
        part_hint = part_hint.format(format_rule=_P5_FORMAT_RULE[fmt])
    if part_code == "P7" and request.passage_format in ("double", "triple"):
        n_docs = 2 if request.passage_format == "double" else 3
        part_hint = part_hint.replace(
            "- Mỗi item gồm 1 đoạn văn đọc hiểu",
            f"- Mỗi item BẮT BUỘC là 1 bộ {n_docs} văn bản tiếng Anh liên quan với nhau, nối trong passage_content và "
            f"translation bằng chuỗi `<hr class=\"passage-divider\" />`; có câu hỏi phải đối chiếu các văn bản. "
            "Mỗi item gồm 1 đoạn văn đọc hiểu",
        )

    passage_types = await content_client.get_taxonomy("passage-types")
    pt_code = next((t["code"] for t in passage_types if t["id"] == request.passage_type_id), None)
    topic_hint = await _topic_hint(request, grammar, vocab)

    tasks = []
    for c in chunks:
        is_passage = part_code in PASSAGE_PARTS
        count_str = f"1 đoạn kèm đúng {c} câu hỏi" if is_passage else f"{c} câu độc lập"
        system_prompt = _BASE_SYSTEM.format(
            part_code=part_code, difficulty=request.difficulty, count=count_str,
            grammar_codes=", ".join(sorted(grammar_codes)) or "(không có)",
            vocab_codes=", ".join(sorted(t["code"] for t in vocab)) or "(không có)",
            explanation_rule=("để chuỗi rỗng (giải thích viết ở bước sau)." if use_rag else
                              "tiếng Việt, ngắn gọn, nêu vì sao đáp án đúng và từng phương án sai."),
            schema=schema_json,
        ) + f"\n{part_hint}\n{_DIFFICULTY_GUIDE.get(request.difficulty, '')}\n{topic_hint}" \
            + _exemplar_text(part_code, fmt, db_examples)
        user_prompt = f"Viết {count_str} TOEIC {part_code}, độ khó {request.difficulty}."
        if is_passage and pt_code:
            user_prompt += f"\n- Loại văn bản bắt buộc: {pt_code}."
        if request.style_notes:
            user_prompt += f"\nGhi chú của người soạn: {request.style_notes}"
        image_url = request.image_config.image_url if request.image_config.enabled else None
        tasks.append((system_prompt, user_prompt, image_url))

    # Lần lượt từng chunk, nghỉ giữa các lần gọi cho hợp hạn mức bản miễn phí
    items: list[PassageWithQuestionsLLM] = []
    for i, (sp, up, img) in enumerate(tasks):
        if i:
            await asyncio.sleep(3)
        out = await _generate_chunk(sp, up, check_cancel, result, image_url=img, grayscale=part_code == "P1")
        items.extend(out.items[:1] if part_code in PASSAGE_PARTS else out.items)

    logger.info("[generate_questions] %s: LLM trả %d item cho %d chunk", part_code, len(items), len(chunks))
    await _build_payloads(items, request, part_code, fmt, grammar_codes, use_rag, result, check_cancel)
    return result


async def _build_payloads(
    items: list[PassageWithQuestionsLLM],
    request: GenerateQuestionRequest,
    part_code: str,
    fmt: Optional[str],
    grammar_codes: set[str],
    use_rag: bool,
    result: GenerationResult,
    check_cancel: Optional[Callable[[], bool]],
) -> None:
    question_type = _PART_QUESTION_TYPE_CODE.get(part_code, "group")
    listening = part_code in LISTENING_PARTS
    seen_vectors: list[list[float]] = []

    for item_idx, item in enumerate(items):
        if check_cancel and check_cancel():
            raise asyncio.CancelledError("Job cancelled by user")
        passage_text = item.passage_content or item.transcript
        is_group = part_code in PASSAGE_PARTS

        # 1. Kiểm từng câu. Câu lẻ: loại riêng câu sai. Nhóm câu: một câu sai thì loại cả nhóm.
        checked = [(q, question_issues(q, part_code, fmt, grammar_codes)) for q in item.questions]
        if is_group and any(iss for _, iss in checked):
            reasons = [f"Câu {k + 1}: {m}" for k, (_, iss) in enumerate(checked) for m in iss]
            result.rejected.append({"stage": "check", "reasons": reasons, "preview": (passage_text or "")[:140]})
            continue
        for q, iss in checked:
            if iss and not is_group:
                result.rejected.append({"stage": "check", "reasons": iss, "preview": _preview(q)})
        valid = [q for q, iss in checked if not iss]

        # 2. Nhóm câu: passage + audio cả bài
        passage_payload: Optional[dict] = None
        if is_group and passage_text:
            audio_url = None
            if listening and item.transcript:
                if part_code == "P3":
                    audio_url = await generate_dialogue_audio(item.transcript, folder="passages")
                else:
                    audio_url = await generate_audio_from_text(
                        item.transcript, voice=request.audio_config.voice_male or "en-US-GuyNeural", folder="passages")
            passage_payload = {
                "content": item.passage_content,
                "typeCode": item.passage_type_code if not (part_code == "P7" and request.passage_format in ("double", "triple")) else None,
                "format": request.passage_format if part_code == "P7" else None,
                "transcript": item.transcript,
                "translation": item.translation,
                "audioUrl": audio_url,
                "imageUrl": request.image_config.image_url if request.image_config.enabled else None,
            }
            if part_code == "P3":
                passage_payload["speakerCount"] = _count_speakers(item.transcript)

        for q in valid:
            if check_cancel and check_cancel():
                raise asyncio.CancelledError("Job cancelled by user")

            # 3. Xáo đáp án (LLM hay để đáp án đúng ở A) rồi gán lại nhãn
            choices = [{"content": _clean_choice(c.content), "isCorrect": c.is_correct} for c in q.choices]
            random.shuffle(choices)
            for k, c in enumerate(choices):
                c["label"] = "ABCD"[k]

            # 4. Nhãn theo từng câu
            grammar_ids = [i for i in [await content_client.get_grammar_topic_id_by_code(c) for c in q.grammar_topic_codes] if i]
            vocab_ids = [i for i in [await content_client.get_vocab_topic_id_by_code(c) for c in q.vocab_topic_codes] if i]
            format_codes = list(q.question_format_codes)
            if part_code == "P5":
                p5_format = fmt or ("vocabulary" if "vocabulary" in format_codes and not grammar_ids else "grammar")
                format_codes = [p5_format]
                if p5_format == "vocabulary":
                    grammar_ids = []
            if part_code == "P6" and _is_sentence_insertion(q.choices) and "sentence-insertion" not in format_codes:
                format_codes.append("sentence-insertion")
            format_ids = [i for i in [await content_client.get_question_format_id_by_code(c) for c in format_codes] if i]

            # 5. Kiểm trùng (câu lẻ): với ngân hàng và với các câu trước trong lô
            embedding: Optional[list[float]] = None
            dup_flag: Optional[dict] = None
            try:
                embedding = await asyncio.to_thread(
                    llm_client.embed, embedding_text(passage_text, q.content, choices))
            except Exception as exc:
                logger.warning("Không tạo được embedding: %s", exc)
            if embedding and not is_group:
                best_batch = max((_cosine(embedding, v) for v in seen_vectors), default=0.0)
                if best_batch >= DUP_REJECT:
                    result.rejected.append({"stage": "duplicate", "preview": _preview(q),
                                            "reasons": [f"Giống {best_batch:.2f} với một câu khác trong cùng lô."]})
                    continue
                similar = await content_client.similar_questions(embedding, part_id=request.part_id, limit=1)
                if similar:
                    top = similar[0]
                    if top["similarity"] >= DUP_REJECT:
                        result.rejected.append({"stage": "duplicate", "preview": _preview(q),
                                                "reasons": [f"Giống {top['similarity']:.2f} với {top.get('code') or 'câu đã có'}."]})
                        continue
                    if top["similarity"] >= DUP_FLAG:
                        dup_flag = {"similar_id": top["id"], "similar_code": top.get("code"),
                                    "similarity": top["similarity"]}
                seen_vectors.append(embedding)

            # 6. Giải thích qua RAG (câu lẻ); lỗi thì giữ giải thích LLM viết kèm (nếu có)
            explanation = q.explanation
            if use_rag:
                try:
                    result.llm_calls += 1
                    text, sources, model = await asyncio.to_thread(
                        explain_with_rag, q.content, choices, part_code, q.grammar_topic_codes)
                    result.models.add(model.removesuffix("-rag"))
                    explanation = with_sources(text, sources)
                except Exception as exc:
                    logger.warning("Không viết được giải thích RAG: %s", exc)

            # 7. Audio câu nghe lẻ (Part 1/2 bắt buộc có audio theo chuẩn đề)
            audio_url = None
            if part_code in ("P1", "P2"):
                spoken = ([] if part_code == "P1" else [q.content]) + [f"{c['label']}. . . . {c['content']}" for c in choices]
                voice = request.audio_config.voice_female or "en-US-JennyNeural"
                audio_url = await generate_audio_with_pauses(spoken, pause_ms=1500, voice=voice, folder="questions")
            elif part_code in ("P3", "P4") and q.content:
                audio_url = await generate_audio_from_text(
                    q.content, voice=request.audio_config.voice_female or "en-US-JennyNeural", folder="questions")

            payload: dict = {
                "partId": request.part_id,
                "questionTypeCode": question_type,
                "content": q.content,
                "difficulty": q.difficulty if q.difficulty in ("easy", "medium", "hard") else request.difficulty,
                "explanation": explanation or None,
                "translation": q.translation,
                "audioUrl": audio_url,
                "imageUrl": request.image_config.image_url if (request.image_config.enabled and not passage_payload) else None,
                "choices": choices,
                "grammarTopicIds": grammar_ids,
                "vocabTopicIds": vocab_ids,
                "questionFormatIds": format_ids,
            }
            if request.image_config.enabled and request.image_config.credit and not passage_payload:
                payload["imageCredit"] = request.image_config.credit
            if embedding:
                payload["embedding"] = embedding
            if passage_payload:
                payload["passage"] = passage_payload
                payload["passageGroupKey"] = f"item-{item_idx}"
            if dup_flag:
                result.flagged[len(result.payloads)] = dup_flag
            result.payloads.append(payload)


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
