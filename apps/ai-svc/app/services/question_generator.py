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

Giai đoạn 1: câu lẻ P5 → P2 → P1. Giai đoạn 2: nhóm câu là một đơn vị (testlet), làm lần lượt P6 → P7 → P3 → P4;
khuôn chưa làm lại vẫn chạy được nhưng qua cùng bộ kiểm tra nhóm.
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
from app.services.explainer import explain_group_with_rag, explain_with_rag, with_sources
from app.services.graphics import graphic_cells, graphic_issues, graphic_text, render_svg, upload_svg
from app.services.layouts import LAYOUT_KINDS, SLOT_CODE_RE, Layout, layout_issues, plan_layout
from app.services.part2_formats import P2_FORMAT_RULES, part2_format
from app.services.tts_service import generate_audio_from_text, generate_audio_with_pauses, generate_dialogue_audio

logger = logging.getLogger(__name__)

MAX_RETRIES = 4
PASSAGE_PARTS = {"P3", "P4", "P6", "P7"}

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

# Nhóm câu (giai đoạn 2): cỡ nhóm theo chuẩn đề, P7 lấy theo yêu cầu (2–4 đơn, 5 đôi / ba)
_GROUP_SIZE = {"P3": 3, "P4": 3, "P6": 4}
_P6_FORMATS = {"grammar", "vocabulary", "sentence-insertion"}
_P6_TYPES = {"email", "letter", "memo", "notice", "announcement", "article", "advertisement", "instructions",
             "information"}
_P7_DOCS = {"single": 1, "double": 2, "triple": 3}
_P7_FORMATS = {"main-idea", "detail", "inference", "not-true", "vocabulary-in-context", "sentence-insertion",
               "implied-meaning", "cross-reference"}
_P7_MULTI_ONLY = {"cross-reference"}
_P7_SINGLE_ONLY = {"sentence-insertion", "implied-meaning"}
_CHAT_TYPES = {"text-message-chain", "online-chat"}
_DOC_SEPARATOR = "\n\n---\n\n"  # cùng quy ước với seed (content-svc seed-content.ts)
_INSERT_MARKS = ["[1]", "[2]", "[3]", "[4]"]
_CHAT_TURN_RE = re.compile(r"^\*\*[^*\n]+\*\*\s*\[\d{1,2}:\d{2}\s*[AP]\.M\.\]", re.MULTILINE)
_QUOTED_RE = re.compile(r"[\"“]([^\"”]{2,})[\"”]")
_SUPERLATIVE_RE = re.compile(r"\b(highest|lowest|largest|smallest|biggest|most|least|fewest|greatest)\b", re.I)
_SCENARIOS = [
    "cửa hàng bán lẻ / khách hàng", "nhà hàng, đặt bàn, phục vụ", "khách sạn, đặt phòng", "sân bay, chuyến bay",
    "tàu / xe buýt, lịch trình", "bảo tàng, tham quan có hướng dẫn", "hội nghị, hội thảo chuyên ngành",
    "tuyển dụng, phỏng vấn", "đào tạo nhân viên mới", "giao hàng, kho vận", "sửa chữa, bảo trì thiết bị",
    "ngân hàng, thanh toán", "phòng khám, đặt lịch hẹn", "quảng cáo sản phẩm mới", "sự kiện cộng đồng, gây quỹ",
    "dịch vụ khách hàng qua điện thoại", "dự án xây dựng", "nghiên cứu thị trường, khảo sát", "thư viện, sách",
    "chương trình phát thanh: thời tiết / giao thông / tin địa phương", "triển lãm thương mại", "chuyển văn phòng",
]
_GRAPHIC_KINDS = {"table": 3, "bar_chart": 1, "line_chart": 1, "pie_chart": 1, "area_row": 1, "room_plan": 1,
                  "street_map": 1}
_LISTENING_FORMATS = {"main-idea", "detail", "inference", "implied-meaning", "graphic"}
# Hướng dẫn khi yêu cầu sinh Part 3/4 theo dạng câu (dạng graphic đi qua with_graphic): mỗi nhóm có ít nhất 1 câu dạng này
_P34_FORMAT_RULES = {
    "main-idea": "câu hỏi chủ đề / mục đích chính ('What are the speakers mainly discussing?', 'Why is the speaker calling?').",
    "detail": "câu hỏi chi tiết cụ thể nêu trong bài (ai, cái gì, khi nào, ở đâu, bao nhiêu).",
    "inference": "câu hỏi suy luận điều không nói thẳng ('What will the man probably do next?', 'Who most likely is the speaker?').",
    "implied-meaning": "câu hàm ý trích lời nói ('What does the woman mean when she says, \"…\"?'); câu trích có nguyên văn trong bài.",
}
# Dạng câu Part 1 theo tranh (Part 2 do content-svc tự gắn theo câu chữ khi lưu câu)
_P1_FORMATS = {"photo-one-person", "photo-people", "photo-scene"}
_TURN_LABEL_RE = re.compile(r"^\s*([MW]2?)\s*:", re.MULTILINE)
_BLANK_RE = re.compile(r"-{4,}|_{4,}")
_MARK_RE = re.compile(r"\{\{\d+\}\}|[*#>]")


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
not-true, implied-meaning, sentence-insertion, cross-reference, graphic, photo-one-person, photo-people, photo-scene.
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
- question_format_codes = ĐÚNG 1 mã theo nội dung ảnh: photo-one-person (đúng 1 người) | photo-people (từ 2 người)
  | photo-scene (không có người: đồ vật, phong cảnh). translation = bản dịch câu mô tả đúng.""",
    "P6": """\
KHUÔN PART 6 · Text Completion:
- Mỗi item là 1 văn bản công việc hoàn chỉnh, 120–170 từ, có tiêu đề / dòng To-From-Subject / lời chào hợp loại văn bản.
  passage_type_code: email | letter | memo | notice | announcement | article | advertisement | instructions | information.
- Văn bản có ĐÚNG 4 chỗ trống, đánh dấu {{1}}, {{2}}, {{3}}, {{4}} theo thứ tự xuất hiện, mỗi dấu đúng 1 lần.
  Không dùng "-------" hay "____".
- questions: ĐÚNG 4 câu, theo thứ tự chỗ trống. content = "" (Part 6 không in câu hỏi riêng), translation = null.
- Mỗi câu gắn ĐÚNG 1 mã question_format_codes:
  - "grammar": 4 phương án cùng gốc từ / thì / đại từ; phải đọc NGỮ CẢNH ngoài câu chứa chỗ trống mới chọn được
    (vd. thì phụ thuộc mốc thời gian nêu ở câu khác). grammar_topic_codes = đúng 1 mã.
  - "vocabulary": 4 từ cùng từ loại khác nghĩa, hoặc 4 từ nối (However, Therefore…) phụ thuộc quan hệ giữa hai câu.
  - "sentence-insertion": ĐÚNG 1 câu trong nhóm. Chỗ trống đứng riêng thành một câu; 4 phương án là 4 CÂU HOÀN
    CHỈNH cùng chủ đề, chỉ 1 câu nối mạch với câu trước và câu sau.
- Phân bố: 2 grammar, 1 vocabulary, 1 sentence-insertion; vị trí câu chèn câu thay đổi giữa các nhóm.
- Tránh câu khuôn sáo lặp lại giữa các bài (vd. "Thank you for your cooperation / patience").
- vocab_topic_codes của MỌI câu = cùng 1 mã chủ đề bối cảnh của văn bản.
- transcript = null. translation (của item) = bản dịch tiếng Việt TOÀN BỘ văn bản, giữ nguyên {{1}}…{{4}}.""",
    "P7": """\
KHUÔN PART 7 · Reading Comprehension, bài đơn:
- Mỗi item là 1 văn bản công việc (passage_content) + ĐÚNG số câu được yêu cầu. documents = null, transcript = null.
  passage_type_code: email | letter | memo | notice | announcement | article | advertisement | form | invoice |
  schedule | web-page | review | information | coupon | flyer | pamphlet | meeting-minutes | instructions |
  text-message-chain | online-chat.
- Độ dài: 2 câu ≈ 100–160 từ; 3 câu ≈ 150–230 từ; 4 câu ≈ 220–320 từ. Văn bản đủ thông tin để trả lời, không mơ hồ.
- Mỗi câu: content = câu hỏi in đầy đủ; translation = bản dịch câu hỏi; gắn ĐÚNG 1 mã question_format_codes:
  main-idea (mục đích / chủ đề), detail, inference ("What is suggested / indicated about…"),
  not-true ("What is NOT mentioned / stated…"), vocabulary-in-context, sentence-insertion, implied-meaning.
- vocabulary-in-context: content = 'In the [loại văn bản], the word "X" in paragraph N, line M, is closest in meaning to';
  X phải có nguyên văn trong văn bản; 4 phương án là 4 từ / cụm từ.
- sentence-insertion (TỐI ĐA 1 câu, chỉ khi có 3–4 câu, văn bản dạng article / email / letter / notice):
  văn bản đánh dấu đủ [1] [2] [3] [4] mỗi dấu 1 lần ở 4 vị trí khác nhau (đứng riêng, vd. "... office. [2] The ...");
  content = 'In which of the positions marked [1], [2], [3], and [4] does the following sentence best belong?'
  + xuống 2 dòng + câu cần chèn trong ngoặc kép; 4 phương án đúng thứ tự: "[1]", "[2]", "[3]", "[4]".
- text-message-chain (2 người) / online-chat (3–4 người): mỗi lượt viết "**Tên đầy đủ** [10:02 A.M.]" rồi xuống dòng
  nội dung, các lượt cách nhau 1 dòng trống. Có ĐÚNG 1 câu implied-meaning:
  'At 10:07 A.M., what does Ms. X most likely mean when she writes, "…"?', câu trích có nguyên văn trong tin nhắn đó.
  implied-meaning chỉ dùng cho hai loại này.
- vocab_topic_codes của MỌI câu = cùng 1 mã chủ đề bối cảnh; grammar_topic_codes = [].
- translation (của item) = bản dịch tiếng Việt TOÀN BỘ văn bản.""",
    "P3": """\
KHUÔN PART 3 · Conversations:
- Mỗi item là 1 hội thoại công việc + ĐÚNG 3 câu. passage_content = null, documents = null, passage_type_code = "conversation".
- transcript: mỗi lượt 1 dòng, bắt đầu bằng nhãn người nói "M:" (nam) hoặc "W:" (nữ); hội thoại 3 người thêm "M2:" / "W2:".
  Không dùng tên làm nhãn. 2 người: 8–10 lượt, 3 người: 9–12 lượt; tổng 120–200 từ. Người nói gọi tên nhau tự nhiên.
- Mỗi câu: content = câu hỏi in đầy đủ ("What are the speakers mainly discussing?", "What does the woman suggest?"…);
  translation = bản dịch câu hỏi; gắn ĐÚNG 1 mã question_format_codes: main-idea | detail | inference | implied-meaning | graphic.
- Thứ tự câu theo diễn biến hội thoại: câu 1 hỏi phần đầu (chủ đề / nơi chốn / nghề), câu 2 giữa, câu 3 cuối (việc sẽ làm tiếp).
- implied-meaning (tối đa 1): 'What does the man mean when he says, "…"?' / 'Why does the woman say, "…"?';
  câu trích có nguyên văn trong transcript.
- 4 phương án ngắn, diễn đạt lại (paraphrase) chứ không lặp nguyên từ trong hội thoại; nhiễu dùng từ có trong bài nhưng sai ý.
- vocab_topic_codes của MỌI câu = cùng 1 mã chủ đề bối cảnh; grammar_topic_codes = [].
- translation (của item) = bản dịch tiếng Việt toàn bộ transcript, giữ nhãn người nói.""",
    "P4": """\
KHUÔN PART 4 · Talks:
- Mỗi item là 1 bài nói của MỘT người + ĐÚNG 3 câu. passage_content = null, documents = null.
  passage_type_code: talk | announcement | telephone-message | broadcast | excerpt-from-meeting | tour-information |
  introduction | instructions | advertisement.
- transcript: đoạn nói liền mạch 110–170 từ, KHÔNG có nhãn người nói. speaker_gender = giới tính người nói
  (khớp tên nếu người nói tự giới thiệu). Mở đầu tự nhiên theo loại bài nói ("Thank you for calling…", "Good morning,
  and welcome to…", "Hi Tom, this is…", "In local news…"); KHÔNG mở đầu bằng "Attention all staff".
- Câu hàm ý: chép NGUYÊN VĂN một câu ngắn có trong transcript (đủ từ, không lược), đặt trong ngoặc kép.
- Mỗi câu: content = câu hỏi in đầy đủ ("Who most likely is the speaker?", "What are listeners asked to do?"…);
  translation = bản dịch câu hỏi; gắn ĐÚNG 1 mã question_format_codes: main-idea | detail | inference | implied-meaning | graphic.
- Thứ tự câu theo diễn biến bài nói (đầu → giữa → cuối).
- implied-meaning (tối đa 1): 'Why does the speaker say, "…"?' / 'What does the speaker imply when she says, "…"?';
  câu trích có nguyên văn trong transcript.
- 4 phương án ngắn, diễn đạt lại; nhiễu dùng từ có trong bài nhưng sai ý.
- vocab_topic_codes của MỌI câu = cùng 1 mã chủ đề bối cảnh; grammar_topic_codes = [].
- translation (của item) = bản dịch tiếng Việt toàn bộ transcript.""",
}

_GRAPHIC_HINT = """\
KÈM HÌNH (bắt buộc với yêu cầu này):
- graphic = 1 hình đúng kiểu được yêu cầu trong lời nhắn (graphic.kind):
  - "table": lịch, bảng giá, danh mục phòng ban / tầng, đơn hàng; 2–4 cột, 3–6 dòng, chữ ngắn.
  - "bar_chart": 3–6 cột, labels + values + unit (vd. doanh số theo chi nhánh).
  - "line_chart": 3–8 mốc thời gian (labels: tháng / quý / ngày) + values + unit (vd. lượng khách theo tháng).
  - "pie_chart": 3–6 phần, values là phần trăm, tổng = 100 (vd. kết quả khảo sát).
  - "area_row" / "room_plan" / "street_map": sơ đồ vị trí đã bày sẵn trong lời nhắn; chỉ đặt tên các ô vào labels và
    bài nghe chỉ đường bằng đúng các quan hệ vị trí được cho.
  Mọi ô / nhãn có nội dung ngắn; không màu, không chú thích ngoài dữ liệu.
- ĐÚNG 1 câu dạng graphic, content = "Look at the graphic." + câu hỏi cụ thể (vd. "Look at the graphic. Which room will
  the meeting be held in?", "Look at the graphic. Which month does the speaker say was unusual?"). 4 phương án là 4 giá
  trị LẤY NGUYÊN VĂN từ hình (cùng loại: 4 tên phòng, 4 tháng, 4 nhãn…).
- Đáp án chỉ tìm được khi ghép bài nghe với hình: bài nghe KHÔNG nói thẳng giá trị đáp án mà nói thông tin ở cột / nhãn
  khác (vd. nói "the cheapest option" hay "on Thursday", đáp án là tên dòng tương ứng trong hình).
- KHÔNG hỏi điều chỉ nhìn hình là trả lời được (vd. "Which group is the largest?"): câu hỏi phải dựa vào một chi tiết
  chỉ có trong bài nghe (vd. người nói nhắc "the group we are targeting next year is the one with 20 percent").
- Bài nghe cũng KHÔNG nói đáp án theo cách khác (đáp án "Quarter 3" thì không được nói "the third quarter"); người nghe
  phải tìm đáp án qua số liệu / vị trí trong hình (vd. "the quarter when sales were lowest", "the room next to the lobby")."""

_NO_GRAPHIC_HINT = "- graphic = null; không dùng dạng câu graphic."

_P7_MULTI_HINT = """\
KHUÔN PART 7 · Reading Comprehension, bài {n_docs} văn bản:
- Mỗi item là 1 bộ ĐÚNG {n_docs} văn bản liên quan nhau, ghi vào documents (mỗi văn bản: type, content, translation);
  passage_content = null, passage_type_code = null, transcript = null.
- Các văn bản khác loại, cùng một tình huống (vd. quảng cáo + email đặt hàng{third}); mỗi văn bản 80–180 từ.
- ĐÚNG 5 câu. Mỗi câu: content = câu hỏi in đầy đủ, thường nêu văn bản được hỏi ("According to the e-mail, …");
  translation = bản dịch câu hỏi; gắn ĐÚNG 1 mã question_format_codes:
  main-idea, detail, inference, not-true, vocabulary-in-context, cross-reference.
- 1–2 câu cross-reference: chỉ trả lời được khi ghép thông tin từ HAI văn bản (vd. giá trong bảng + món trong email).
- vocabulary-in-context: content = 'In the [loại văn bản], the word "X" in paragraph N, line M, is closest in meaning to';
  X có nguyên văn trong văn bản đó.
- Không dùng sentence-insertion, implied-meaning ở bài nhiều văn bản.
- vocab_topic_codes của MỌI câu = cùng 1 mã chủ đề bối cảnh; grammar_topic_codes = [].
- translation (của item) = null (bản dịch ghi theo từng văn bản)."""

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
    # Sinh đúng 1 dạng Part 2: mẫu cùng dạng (mẫu trộn dạng của "P2" làm LLM lẫn sang dạng khác)
    "P2:wh-question": [
        'content: "When will the new printer be delivered?"\n'
        '  choices: Sometime on Thursday. ✓ | It prints in color. | To the second floor.',
        'content: "Who is in charge of the budget report?"\n'
        '  choices: Let me check the schedule. ✓ | Around five thousand dollars. | Yes, it was reported.',
    ],
    "P2:yes-no-question": [
        'content: "Did you receive the shipment from the supplier?"\n'
        '  choices: Yes, it arrived this morning. ✓ | The supplier is on Main Street. | I ship it every Friday.',
        'content: "Is the conference room available this afternoon?"\n'
        '  choices: I\'ll check the calendar. ✓ | Yes, a conference in May. | It was very afternoon.',
    ],
    "P2:tag-negative-question": [
        'content: "The new employee starts on Monday, doesn\'t she?"\n'
        '  choices: Actually, it\'s been moved to Tuesday. ✓ | She works on the monitor. | No, I started the new job.',
        'content: "Haven\'t you finished the sales report yet?"\n'
        '  choices: I\'m almost done. ✓ | It sold very well. | Yes, the finish is nice.',
    ],
    "P2:choice-question": [
        'content: "Would you prefer to meet in the morning or in the afternoon?"\n'
        '  choices: Mornings are better for me. ✓ | Yes, I prefer meeting. | In the main lobby.',
        'content: "Should I print the contract or send it by email?"\n'
        '  choices: Whichever is faster. ✓ | I signed it yesterday. | A new printing machine.',
    ],
    "P2:request-suggestion": [
        'content: "Could you help me carry these boxes to the storage room?"\n'
        '  choices: Sure, I\'ll be right there. ✓ | They\'re in room 204. | I carried it last week.',
        'content: "Why don\'t we order lunch for the training session?"\n'
        '  choices: That\'s a great idea. ✓ | The session is on Friday. | Training lasts two hours.',
    ],
    "P2:statement": [
        'content: "The projector in the meeting room isn\'t working."\n'
        '  choices: I\'ll call the IT department. ✓ | Yes, a meeting at noon. | The room is on the left.',
        'content: "I\'m going to the bank during my lunch break."\n'
        '  choices: Could you deposit this check for me? ✓ | A lunch special. | The bank closes at five.',
    ],
    "P1": [
        'content: "Look at the picture."\n'
        '  choices: A woman is typing on a laptop. ✓ | A woman is closing a window. | Some chairs are stacked. | '
        'A man is answering the phone.',
    ],
    "P6": [
        'passage_type_code: "memo" · passage_content: "To: All staff\\nFrom: Facilities Office\\nSubject: East parking lot\\n\\n'
        'The east parking lot will be closed from June 3 to June 7 while the surface is {{1}}. During this period, '
        'employees may park in the visitor area on Elm Street. {{2}}, spaces there are limited, so we encourage '
        'carpooling. {{3}} Shuttle buses will run every fifteen minutes between Elm Street and the main entrance. '
        'Vehicles displaying a valid {{4}} may still use the north lot."\n'
        '  câu 1 [grammar, passive]: repaved ✓ | repaving | repaves | to repave\n'
        '  câu 2 [vocabulary]: However ✓ | Therefore | Similarly | Otherwise\n'
        '  câu 3 [sentence-insertion]: Employees who live nearby may also walk or cycle to work. ✓ | '
        'The new lot will include charging stations for electric cars. | Please submit expense reports by Friday. | '
        'The visitor area was expanded last year.\n'
        '  câu 4 [vocabulary]: permit ✓ | admission | allowance | approval',
    ],
}


def _exemplar_text(part_code: str, fmt: Optional[str], db_examples: list[dict]) -> str:
    key = f"P5:{fmt or 'grammar'}" if part_code == "P5" else (f"P2:{fmt}" if part_code == "P2" and fmt else part_code)
    lines = list(_EXEMPLARS.get(key, []))
    if part_code == "P5" and fmt is None:
        lines += _EXEMPLARS["P5:vocabulary"]
    # Part 2 sinh theo dạng: không đưa câu mẫu soạn tay (trộn đủ dạng) để LLM không lẫn sang dạng khác
    for q in ([] if part_code in PASSAGE_PARTS or key.startswith("P2:") else db_examples):  # câu lẻ soạn tay đã duyệt (source=manual)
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
        # DEF-F13-01: đoạn này từng bị thụt nhầm vào nhánh Part 2 (commit 2825113) nên câu ngữ pháp P5 không được kiểm
        is_grammar = "grammar" in q.question_format_codes or (fmt == "grammar")
        if is_grammar and not any(c in grammar_codes for c in q.grammar_topic_codes):
            issues.append("Câu ngữ pháp chưa gắn được chủ điểm ngữ pháp hợp lệ.")
    if part_code == "P2" and fmt and part2_format(q.content) != fmt:
        # Cùng luật với content-svc (listening-formats.ts) sẽ gắn nhãn khi lưu: câu sai dạng yêu cầu thì loại
        issues.append(f"Câu không thuộc dạng yêu cầu ({fmt}): nhận ra là {part2_format(q.content)}.")
    if part_code == "P6":
        kinds = [c for c in q.question_format_codes if c in _P6_FORMATS]
        if len(kinds) != 1:
            issues.append("Câu Part 6 cần đúng 1 dạng: grammar, vocabulary hoặc sentence-insertion.")
        elif kinds[0] == "grammar" and not any(c in grammar_codes for c in q.grammar_topic_codes):
            issues.append("Câu ngữ pháp chưa gắn được chủ điểm ngữ pháp hợp lệ.")
        elif kinds[0] == "sentence-insertion" and not _is_sentence_insertion(q.choices):
            issues.append("Câu chèn câu cần 4 phương án là câu hoàn chỉnh.")
    if part_code == "P1":
        colored = [c.label for c in q.choices if _COLOR_RE.search(c.content or "")]
        if colored:
            issues.append(f"Phương án ({', '.join(colored)}) tả màu sắc, ảnh Part 1 là ảnh đen trắng.")
    return issues


def item_text(item: PassageWithQuestionsLLM) -> str:
    """Toàn văn của nhóm: đoạn văn, các văn bản (P7 đôi / ba, nối như seed) hoặc transcript."""
    if item.documents:
        return _DOC_SEPARATOR.join(d.content for d in item.documents)
    return item.passage_content or item.transcript or ""


def group_issues(item: PassageWithQuestionsLLM, part_code: str, size: int, n_docs: int = 1,
                 type_codes: Optional[set[str]] = None, with_graphic: bool = False,
                 layout: Optional[Layout] = None, want_format: Optional[str] = None,
                 want_speakers: Optional[int] = None) -> list[str]:
    """Cấu trúc cả nhóm (cỡ nhóm, chỗ trống P6, văn bản P7, transcript P3/P4…).
    content-svc kiểm lại bằng groupStructureIssues khi lưu."""
    issues: list[str] = []
    if len(item.questions) != size:
        issues.append(f"Part {part_code[1:]}: nhóm cần đúng {size} câu (có {len(item.questions)}).")
    if part_code == "P7":
        issues += _p7_issues(item, n_docs, type_codes or set())
    if part_code in ("P3", "P4"):
        issues += _listening_issues(item, part_code, type_codes or set(), with_graphic, layout, want_format, want_speakers)
    if part_code == "P6":
        text = item.passage_content or ""
        for n in range(1, size + 1):
            k = text.count(f"{{{{{n}}}}}")
            if k != 1:
                issues.append(f"Đoạn văn cần đúng 1 chỗ trống {{{{{n}}}}} (có {k}).")
        if _BLANK_RE.search(text):
            issues.append("Đoạn văn còn chỗ trống kiểu cũ (---- / ____), phải dùng {{1}}…{{4}}.")
        ins = sum("sentence-insertion" in q.question_format_codes for q in item.questions)
        if ins != 1:
            issues.append(f"Part 6: mỗi đoạn cần đúng 1 câu chèn câu (có {ins}).")
        words = len(_MARK_RE.sub(" ", text).split())
        if not 80 <= words <= 260:
            issues.append(f"Văn bản Part 6 dài {words} từ (chuẩn khoảng 120–170).")
    return issues


def _listening_issues(item: PassageWithQuestionsLLM, part_code: str, type_codes: set[str],
                      with_graphic: bool, layout: Optional[Layout] = None, want_format: Optional[str] = None,
                      want_speakers: Optional[int] = None) -> list[str]:
    issues: list[str] = []
    transcript = (item.transcript or "").strip()
    if not transcript:
        return ["Chưa có transcript bài nghe."]
    lines = [l.strip() for l in transcript.split("\n") if l.strip()]
    if part_code == "P3":
        labels = [_TURN_LABEL_RE.match(l) for l in lines]
        if not all(labels):
            issues.append('Mỗi lượt hội thoại phải bắt đầu bằng nhãn "M:", "W:", "M2:" hoặc "W2:".')
        speakers = {m.group(1) for m in labels if m}
        if not 2 <= len(speakers) <= 3:
            issues.append(f"Hội thoại cần 2–3 người nói (có {len(speakers)}).")
        if want_speakers and len(speakers) != want_speakers:
            issues.append(f"Yêu cầu hội thoại {want_speakers} người nói (có {len(speakers)}).")
        if len(lines) < 6:
            issues.append(f"Hội thoại quá ngắn ({len(lines)} lượt).")
    else:
        if any(_TURN_LABEL_RE.match(l) for l in lines):
            issues.append("Bài nói Part 4 chỉ có một người nói, không ghi nhãn người nói.")
        if item.passage_type_code not in type_codes:
            issues.append(f"Loại bài nói không có trong danh mục: {item.passage_type_code}.")
    words = len(_TURN_LABEL_RE.sub(" ", transcript).split())
    if not 80 <= words <= 260:
        issues.append(f"Bài nghe dài {words} từ (chuẩn khoảng 110–200).")

    kinds = []
    for k, q in enumerate(item.questions, 1):
        own = [c for c in q.question_format_codes if c in _LISTENING_FORMATS]
        if len(own) != 1:
            issues.append(f"Câu {k}: cần đúng 1 dạng câu Part {part_code[1:]}.")
        kinds.append(own[0] if own else None)
        if not (q.content or "").strip():
            issues.append(f"Câu {k}: chưa có câu hỏi.")
    if want_format and want_format not in kinds:
        issues.append(f"Yêu cầu có ít nhất 1 câu dạng {want_format} trong nhóm.")
    for q, c in zip(item.questions, kinds):
        if c == "implied-meaning":
            quote = _QUOTED_RE.search(q.content or "")
            if not quote or not _quoted_in(quote.group(1), transcript):
                issues.append(f"Câu hàm ý trích câu không có nguyên văn trong bài nghe"
                              f"{f' (trích: “{quote.group(1)[:80]}”)' if quote else ''}.")
    if kinds.count("implied-meaning") > 1:
        issues.append("Mỗi nhóm tối đa 1 câu hàm ý.")

    graphic_qs = [q for q, c in zip(item.questions, kinds) if c == "graphic"]
    if not with_graphic:
        if graphic_qs or item.graphic:
            issues.append("Nhóm không yêu cầu hình nhưng có hình / câu graphic.")
        return issues
    g = item.graphic
    if not g:
        return issues + ["Thiếu hình (graphic) cho nhóm có yêu cầu kèm hình."]
    # Sơ đồ vị trí: phương án là tên các ô AI đặt; bảng / biểu đồ: mọi chữ / số trong hình
    issues += layout_issues(layout, g.kind, g.labels) if layout else graphic_issues(g)
    figure_cells = set(g.labels) if layout else graphic_cells(g)
    if layout and (SLOT_CODE_RE.search(transcript) or any(
            SLOT_CODE_RE.search(q.content or "") or any(SLOT_CODE_RE.search(c.content) for c in q.choices)
            for q in item.questions)):
        issues.append("Bài nghe / câu hỏi dùng mã nội bộ S1, S2… của sơ đồ thay cho tên thật.")
    if len(graphic_qs) != 1:
        issues.append(f"Nhóm kèm hình cần đúng 1 câu graphic (có {len(graphic_qs)}).")
    for q in graphic_qs:
        if not (q.content or "").startswith("Look at the graphic"):
            issues.append('Câu graphic phải bắt đầu bằng "Look at the graphic."')
        if g.kind in ("bar_chart", "line_chart", "pie_chart") and _SUPERLATIVE_RE.search(q.content or ""):
            issues.append("Câu graphic hỏi giá trị lớn / nhỏ nhất: chỉ nhìn biểu đồ là trả lời được.")
        cells = {_norm(c) for c in figure_cells}
        missing = [f"({c.label}) \"{_clean_choice(c.content)}\"" for c in q.choices
                   if _norm(_clean_choice(c.content)) not in cells]
        if missing:
            issues.append(f"Phương án {', '.join(missing)} của câu graphic không có trong hình.")
        right = next((_clean_choice(c.content) for c in q.choices if c.is_correct), "")
        # Theo ranh giới từ và giữ hoa thường của nhãn ngắn: tháng "May" không trùng động từ "may"
        if right and (re.search(rf"(?<!\w){re.escape(right.rstrip('.'))}(?!\w)", transcript,
                                0 if len(right) <= 4 else re.IGNORECASE) or _said_as_ordinal(right, transcript)):
            issues.append(f"Bài nghe nói thẳng đáp án câu graphic (\"{right}\"): không cần nhìn hình.")
    return issues


_ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth",
             "eleventh", "twelfth"]


def _said_as_ordinal(answer: str, transcript: str) -> bool:
    """Đáp án dạng "Quarter 3" / "Floor 2" / "3rd Floor" mà bài nghe nói "the third quarter": vẫn là nói thẳng đáp án."""
    m = re.fullmatch(r"\s*([A-Za-z]+)\s+(\d{1,2})\s*|\s*(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)\s*", answer)
    if not m:
        return False
    word, n = (m.group(1), m.group(2)) if m.group(1) else (m.group(4), m.group(3))
    n = int(n)
    if not 1 <= n <= len(_ORDINALS):
        return False
    ordinal = rf"(?:{_ORDINALS[n - 1]}|{n}(?:st|nd|rd|th))"
    return bool(re.search(rf"\b{ordinal}\s+{re.escape(word)}\b", transcript, re.IGNORECASE))


def _figure_text(item: PassageWithQuestionsLLM, layout: Optional[Layout]) -> str:
    """Hình dạng chữ cho bước viết giải thích: sơ đồ thì kể các quan hệ vị trí, bảng / biểu đồ thì kể dữ liệu."""
    return layout.describe(item.graphic.labels) if layout else graphic_text(item.graphic)


def _plain_words(text: str) -> str:
    """Chữ thường, nháy cong → nháy thẳng, bỏ dấu câu, gộp khoảng trắng."""
    text = text.lower().replace("’", "'").replace("‘", "'")
    return " ".join(re.sub(r"[^\w\s']", " ", text).split())


def _quoted_in(quote: str, text: str) -> bool:
    """Câu / từ được trích có nguyên văn trong bài không (bỏ qua dấu câu và kiểu dấu nháy: câu trích kết thúc
    bằng dấu chấm trong khi bài nói tiếp bằng dấu phẩy vẫn tính là có)."""
    plain = f" {_plain_words(text)} "
    # Trích có lược bớt ("We can… tomorrow"): từng đoạn đều phải có trong bài
    parts = [p for p in (_plain_words(x) for x in re.split(r"…|\.\.\.", quote)) if p]
    return bool(parts) and all(f" {p} " in plain for p in parts)


def _norm(text: str) -> str:
    """So khớp phương án với chữ trong hình: bỏ dấu câu cuối, gộp khoảng trắng, không phân biệt hoa thường."""
    return " ".join(re.sub(r"[.,;:!?\"“”]+(\s|$)", r"\1", text.lower()).split())


def _p7_issues(item: PassageWithQuestionsLLM, n_docs: int, type_codes: set[str]) -> list[str]:
    issues: list[str] = []
    text = item_text(item)
    kinds = []
    for k, q in enumerate(item.questions, 1):
        own = [c for c in q.question_format_codes if c in _P7_FORMATS]
        if len(own) != 1:
            issues.append(f"Câu {k}: cần đúng 1 dạng câu Part 7.")
        kinds.append(own[0] if own else None)
        if not (q.content or "").strip():
            issues.append(f"Câu {k}: chưa có câu hỏi.")
        if "vocabulary-in-context" in own:
            word = _QUOTED_RE.search(q.content or "")
            if not word or not _quoted_in(word.group(1), text):
                issues.append(f"Câu {k}: từ được hỏi nghĩa không có trong văn bản.")

    if n_docs > 1:
        docs = [d for d in (item.documents or []) if d.content.strip()]
        if len(docs) != n_docs:
            issues.append(f"Bộ Part 7 cần đúng {n_docs} văn bản (có {len(docs)}).")
        bad = [d.type for d in docs if d.type not in type_codes]
        if bad:
            issues.append(f"Loại văn bản không có trong danh mục: {', '.join(bad)}.")
        if "cross-reference" not in kinds:
            issues.append("Bài nhiều văn bản cần ít nhất 1 câu đối chiếu (cross-reference).")
        if any(c in _P7_SINGLE_ONLY for c in kinds):
            issues.append("Bài nhiều văn bản không dùng câu chèn câu / câu hàm ý.")
        return issues

    if item.documents and len(item.documents) > 1:
        issues.append("Bài đơn Part 7 chỉ có 1 văn bản.")
    if not text.strip():
        issues.append("Chưa có nội dung văn bản.")
    if item.passage_type_code not in type_codes:
        issues.append(f"Loại văn bản không có trong danh mục: {item.passage_type_code}.")
    if any(c in _P7_MULTI_ONLY for c in kinds):
        issues.append("Câu đối chiếu (cross-reference) chỉ dùng cho bài nhiều văn bản.")
    words = len(_MARK_RE.sub(" ", text).split())
    if not 70 <= words <= 400:
        issues.append(f"Văn bản dài {words} từ (chuẩn khoảng 100–320).")

    is_chat = item.passage_type_code in _CHAT_TYPES
    if is_chat and len(_CHAT_TURN_RE.findall(text)) < 4:
        issues.append('Chuỗi tin nhắn cần ít nhất 4 lượt dạng "**Tên** [10:02 A.M.]".')
    implied = [q for q, c in zip(item.questions, kinds) if c == "implied-meaning"]
    if is_chat and len(implied) != 1:
        issues.append(f"Chuỗi tin nhắn cần đúng 1 câu hàm ý (có {len(implied)}).")
    if implied and not is_chat:
        issues.append("Câu hàm ý chỉ dùng cho chuỗi tin nhắn / trò chuyện trực tuyến.")
    for q in implied:
        quote = _QUOTED_RE.search(q.content or "")
        if not quote or not _quoted_in(quote.group(1), text):
            issues.append(f"Câu hàm ý trích câu không có nguyên văn trong tin nhắn"
                          f"{f' (trích: “{quote.group(1)[:80]}”)' if quote else ''}.")

    inserts = [q for q, c in zip(item.questions, kinds) if c == "sentence-insertion"]
    if len(inserts) > 1:
        issues.append(f"Mỗi bài tối đa 1 câu chèn câu (có {len(inserts)}).")
    if inserts:
        for m in _INSERT_MARKS:
            if text.count(m) != 1:
                issues.append(f"Văn bản cần đúng 1 vị trí {m} (có {text.count(m)}).")
        q = inserts[0]
        if sorted(_clean_choice(c.content) for c in q.choices) != _INSERT_MARKS:
            issues.append('Câu chèn câu: 4 phương án phải là "[1]", "[2]", "[3]", "[4]".')
        if not _QUOTED_RE.search(q.content or ""):
            issues.append("Câu chèn câu chưa có câu cần chèn trong ngoặc kép.")
    elif any(m in text for m in _INSERT_MARKS):
        issues.append("Văn bản có dấu [1]–[4] nhưng không có câu chèn câu.")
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

def group_size_for(request: GenerateQuestionRequest) -> int:
    """Số câu mỗi đơn vị: câu lẻ 1; nhóm theo chuẩn đề (P7 theo yêu cầu: bài đơn 2–4 câu, đôi / ba 5 câu)."""
    part_code = request.part_code.upper()
    if part_code not in PASSAGE_PARTS:
        return 1
    return _GROUP_SIZE.get(part_code) or (
        5 if request.passage_format in ("double", "triple") else request.questions_per_passage)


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
    fmt = request.question_format if part_code in ("P5", "P2") else None
    if part_code == "P2" and fmt not in P2_FORMAT_RULES:
        fmt = None  # chỉ nhận dạng Part 2 (trộn các dạng nếu bỏ trống)
    use_rag = request.rag_explanation
    group_size = group_size_for(request)

    # Chia lô: nhóm câu = 1 đoạn mỗi lần gọi; câu lẻ = tối đa 5 câu mỗi lần (P1: 1 ảnh = 1 câu)
    if part_code in PASSAGE_PARTS:
        chunks = [group_size] * request.count
    else:
        size = 1 if part_code == "P1" else 5
        chunks = [min(size, request.count - i) for i in range(0, request.count, size)]

    part_hint = _PART_HINTS.get(part_code, "")
    if part_code == "P5":
        part_hint = part_hint.format(format_rule=_P5_FORMAT_RULE[fmt])
    if part_code == "P2" and fmt:
        part_hint += (f"\n- CHỈ viết MỘT dạng cho mọi câu trong lô này: {P2_FORMAT_RULES[fmt]} "
                      "Các câu trong lô khác nhau về chủ đề và cách hỏi.")
    n_docs = _P7_DOCS.get(request.passage_format, 1) if part_code == "P7" else 1
    if n_docs > 1:
        part_hint = _P7_MULTI_HINT.format(
            n_docs=n_docs, third=" + phiếu xác nhận" if n_docs == 3 else "")
    if part_code in ("P3", "P4"):
        part_hint += "\n" + (_GRAPHIC_HINT if request.with_graphic else _NO_GRAPHIC_HINT)
        if request.question_format in _P34_FORMAT_RULES:
            part_hint += (f"\n- YÊU CẦU DẠNG CÂU: mỗi nhóm có ÍT NHẤT 1 câu dạng {request.question_format}: "
                          f"{_P34_FORMAT_RULES[request.question_format]} Các nhóm khác nhau về chủ đề và cách hỏi.")
        if part_code == "P3" and request.speaker_count:
            part_hint += (f"\n- YÊU CẦU NGƯỜI NÓI: hội thoại có ĐÚNG {request.speaker_count} người nói "
                          f"({'M, W và M2 hoặc W2' if request.speaker_count == 3 else 'M và W'}).")

    passage_types = await content_client.get_taxonomy("passage-types")
    part_no = int(part_code[1:])
    type_codes = {t["code"] for t in passage_types
                  if not t.get("applicableParts") or part_no in t["applicableParts"]}
    if part_code == "P6":
        type_codes &= _P6_TYPES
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
        if is_passage and not request.style_notes:
            # Không giao bối cảnh thì LLM lặp mãi một kiểu (thông báo nội bộ về sửa văn phòng) → dễ trùng nhau
            user_prompt += f"\n- Bối cảnh của nhóm này: {random.choice(_SCENARIOS)}."
        layout: Optional[Layout] = None
        if request.with_graphic and part_code in ("P3", "P4"):
            # Chọn kiểu hình thay cho LLM (để tự chọn thì gần như luôn ra bảng); bảng hay gặp nhất trong đề thật.
            # Sơ đồ vị trí: ai-svc bày sẵn bố cục + quan hệ vị trí, LLM chỉ đặt tên ô và viết bài nghe theo đó
            kind = random.choices(list(_GRAPHIC_KINDS), weights=list(_GRAPHIC_KINDS.values()))[0]
            if kind in LAYOUT_KINDS:
                layout = plan_layout(kind)
                user_prompt += "\n" + layout.prompt()
            else:
                user_prompt += f"\n- Hình bắt buộc kiểu graphic.kind = \"{kind}\"."
        if request.style_notes:
            user_prompt += f"\nGhi chú của người soạn: {request.style_notes}"
        image_url = request.image_config.image_url if request.image_config.enabled else None
        tasks.append((system_prompt, user_prompt, image_url, layout))

    # Lần lượt từng chunk, nghỉ giữa các lần gọi cho hợp hạn mức bản miễn phí
    items: list[PassageWithQuestionsLLM] = []
    layouts: list[Optional[Layout]] = []  # sơ đồ đã bày cho từng nhóm (cùng thứ tự với items)
    for i, (sp, up, img, layout) in enumerate(tasks):
        if i:
            await asyncio.sleep(3)
        out = await _generate_chunk(sp, up, check_cancel, result, image_url=img, grayscale=part_code == "P1")
        got = out.items[:1] if part_code in PASSAGE_PARTS else out.items
        items.extend(got)
        layouts.extend([layout] * len(got))

    logger.info("[generate_questions] %s: LLM trả %d item cho %d chunk", part_code, len(items), len(chunks))
    await _build_payloads(items, request, part_code, fmt, grammar_codes, use_rag, result, check_cancel,
                          group_size=group_size, type_codes=type_codes, fallback_type=pt_code, n_docs=n_docs,
                          layouts=layouts)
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
    group_size: int = 1,
    type_codes: Optional[set[str]] = None,
    fallback_type: Optional[str] = None,
    n_docs: int = 1,
    layouts: Optional[list[Optional[Layout]]] = None,
) -> None:
    seen_vectors: list[list[float]] = []
    for item_idx, item in enumerate(items):
        _raise_if_cancelled(check_cancel)
        if part_code in PASSAGE_PARTS:
            layout = layouts[item_idx] if layouts and item_idx < len(layouts) else None
            await _build_group(item_idx, item, request, part_code, grammar_codes, use_rag, result, check_cancel,
                               seen_vectors, group_size, type_codes or set(), fallback_type, n_docs, layout)
        else:
            await _build_singles(item, request, part_code, fmt, grammar_codes, use_rag, result, check_cancel,
                                 seen_vectors)


def _raise_if_cancelled(check_cancel: Optional[Callable[[], bool]]) -> None:
    if check_cancel and check_cancel():
        raise asyncio.CancelledError("Job cancelled by user")


def _shuffled_choices(q: QuestionLLM, keep_order: bool = False) -> list[dict]:
    """Xáo đáp án (LLM hay để đáp án đúng ở A) rồi gán lại nhãn. Câu chèn câu P7 giữ [1]–[4] theo thứ tự như đề thật."""
    choices = [{"content": _clean_choice(c.content), "isCorrect": c.is_correct} for c in q.choices]
    if keep_order:
        choices.sort(key=lambda c: c["content"])
    else:
        random.shuffle(choices)
    for k, c in enumerate(choices):
        c["label"] = "ABCD"[k]
    return choices


async def _embed(text: str) -> Optional[list[float]]:
    try:
        return await asyncio.to_thread(llm_client.embed, text)
    except Exception as exc:
        logger.warning("Không tạo được embedding: %s", exc)
        return None


async def _dedup(embedding: list[float], part_id: int,
                 seen_vectors: list[list[float]]) -> tuple[Optional[str], Optional[dict]]:
    """Kiểm trùng với các đơn vị trước trong lô và với ngân hàng cùng Part. Trả (lý do loại, cờ cho người duyệt)."""
    best_batch = max((_cosine(embedding, v) for v in seen_vectors), default=0.0)
    if best_batch >= DUP_REJECT:
        return f"Giống {best_batch:.2f} với một câu khác trong cùng lô.", None
    similar = await content_client.similar_questions(embedding, part_id=part_id, limit=1)
    if similar:
        top = similar[0]
        if top["similarity"] >= DUP_REJECT:
            return f"Giống {top['similarity']:.2f} với {top.get('code') or 'câu đã có'}.", None
        if top["similarity"] >= DUP_FLAG:
            return None, {"similar_id": top["id"], "similar_code": top.get("code"), "similarity": top["similarity"]}
    return None, None


async def _label_ids(q: QuestionLLM, part_code: str, fmt: Optional[str],
                     vocab_fallback: Optional[str] = None) -> tuple[list[int], list[int], list[int]]:
    """Nhãn theo TỪNG câu (không lấy chủ đề trong form làm nhãn thay): id chủ điểm ngữ pháp, chủ đề, dạng câu."""
    grammar_ids = [i for i in [await content_client.get_grammar_topic_id_by_code(c) for c in q.grammar_topic_codes] if i]
    vocab_codes = q.vocab_topic_codes or ([vocab_fallback] if vocab_fallback else [])
    vocab_ids = [i for i in [await content_client.get_vocab_topic_id_by_code(c) for c in vocab_codes] if i]
    format_codes = list(q.question_format_codes)
    if part_code == "P5":
        p5_format = fmt or ("vocabulary" if "vocabulary" in format_codes and not grammar_ids else "grammar")
        format_codes = [p5_format]
        if p5_format == "vocabulary":
            grammar_ids = []
    if part_code in ("P1", "P2"):  # Part nghe câu lẻ không kiểm tra ngữ pháp: chỉ giữ chủ đề bối cảnh
        grammar_ids = []
        # Part 1: dạng theo tranh do AI gắn; Part 2: theo câu chữ (cùng luật content-svc, kiểm ở question_issues)
        format_codes = ([c for c in format_codes if c in _P1_FORMATS][:1] if part_code == "P1"
                        else [part2_format(q.content)])
    if part_code == "P7":
        format_codes = [c for c in format_codes if c in _P7_FORMATS]
        grammar_ids = []
    if part_code in ("P3", "P4"):
        format_codes = [c for c in format_codes if c in _LISTENING_FORMATS]
        grammar_ids = []
    if part_code == "P6":
        format_codes = [c for c in format_codes if c in _P6_FORMATS]
        if format_codes != ["grammar"]:  # câu từ vựng / chèn câu không gắn chủ điểm ngữ pháp
            grammar_ids = []
    format_ids = [i for i in [await content_client.get_question_format_id_by_code(c) for c in format_codes] if i]
    return grammar_ids, vocab_ids, format_ids


async def _build_singles(
    item: PassageWithQuestionsLLM,
    request: GenerateQuestionRequest,
    part_code: str,
    fmt: Optional[str],
    grammar_codes: set[str],
    use_rag: bool,
    result: GenerationResult,
    check_cancel: Optional[Callable[[], bool]],
    seen_vectors: list[list[float]],
) -> None:
    """Câu lẻ (P1, P2, P5): mỗi câu một đơn vị, câu sai thì loại riêng câu đó."""
    for q in item.questions:
        _raise_if_cancelled(check_cancel)
        issues = question_issues(q, part_code, fmt, grammar_codes)
        if issues:
            result.rejected.append({"stage": "check", "reasons": issues, "preview": _preview(q)})
            continue
        choices = _shuffled_choices(q)
        grammar_ids, vocab_ids, format_ids = await _label_ids(q, part_code, fmt)

        # Kiểm trùng với ngân hàng và với các câu trước trong lô
        embedding = await _embed(embedding_text(None, q.content, choices))
        dup_flag: Optional[dict] = None
        if embedding:
            reason, dup_flag = await _dedup(embedding, request.part_id, seen_vectors)
            if reason:
                result.rejected.append({"stage": "duplicate", "preview": _preview(q), "reasons": [reason]})
                continue
            seen_vectors.append(embedding)

        # Giải thích qua RAG; lỗi thì giữ giải thích LLM viết kèm (nếu có)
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

        # Audio câu nghe lẻ (Part 1/2 bắt buộc có audio theo chuẩn đề)
        audio_url = None
        if part_code in ("P1", "P2"):
            spoken = ([] if part_code == "P1" else [q.content]) + [f"{c['label']}. . . . {c['content']}" for c in choices]
            voice = request.audio_config.voice_female or "en-US-JennyNeural"
            audio_url = await generate_audio_with_pauses(spoken, pause_ms=1500, voice=voice, folder="questions")

        image_url = request.image_config.image_url if request.image_config.enabled else None
        payload: dict = {
            "partId": request.part_id,
            "questionTypeCode": _PART_QUESTION_TYPE_CODE.get(part_code, "single"),
            "content": q.content,
            "difficulty": q.difficulty if q.difficulty in ("easy", "medium", "hard") else request.difficulty,
            "explanation": explanation or None,
            "translation": q.translation,
            "audioUrl": audio_url,
            "imageUrl": image_url,
            "choices": choices,
            "grammarTopicIds": grammar_ids,
            "vocabTopicIds": vocab_ids,
            "questionFormatIds": format_ids,
        }
        if image_url and request.image_config.credit:
            payload["imageCredit"] = request.image_config.credit
        if embedding:
            payload["embedding"] = embedding
        if dup_flag:
            result.flagged[len(result.payloads)] = dup_flag
        result.payloads.append(payload)


async def _build_group(
    item_idx: int,
    item: PassageWithQuestionsLLM,
    request: GenerateQuestionRequest,
    part_code: str,
    grammar_codes: set[str],
    use_rag: bool,
    result: GenerationResult,
    check_cancel: Optional[Callable[[], bool]],
    seen_vectors: list[list[float]],
    group_size: int,
    type_codes: set[str],
    fallback_type: Optional[str],
    n_docs: int = 1,
    layout: Optional[Layout] = None,
) -> None:
    """Nhóm câu (P3, P4, P6, P7) là một đơn vị (testlet): kiểm, kiểm trùng, giải thích và lưu theo cả nhóm."""
    passage_text = item_text(item)
    preview = passage_text[:140] + ("…" if len(passage_text) > 140 else "")

    # 1. Cấu trúc nhóm + từng câu; sai một chỗ là loại cả nhóm
    with_graphic = request.with_graphic and part_code in ("P3", "P4")
    want_format = request.question_format if part_code in ("P3", "P4") and request.question_format in _P34_FORMAT_RULES else None
    want_speakers = request.speaker_count if part_code == "P3" else None
    reasons = group_issues(item, part_code, group_size, n_docs, type_codes, with_graphic, layout, want_format,
                           want_speakers) + [
        f"Câu {k + 1}: {m}" for k, q in enumerate(item.questions)
        for m in question_issues(q, part_code, None, grammar_codes)]
    if reasons:
        result.rejected.append({"stage": "check", "reasons": reasons, "preview": preview})
        return

    questions = item.questions
    choice_sets = [_shuffled_choices(q, keep_order="sentence-insertion" in q.question_format_codes and part_code == "P7")
                   for q in questions]

    # 2. Kiểm trùng theo câu đầu (embedding đã gồm 600 ký tự đầu đoạn văn): giống nhóm đã có thì loại cả nhóm
    embeddings = [await _embed(embedding_text(passage_text, q.content, c)) for q, c in zip(questions, choice_sets)]
    dup_flag: Optional[dict] = None
    if embeddings[0]:
        reason, dup_flag = await _dedup(embeddings[0], request.part_id, seen_vectors)
        if reason:
            result.rejected.append({"stage": "duplicate", "reasons": [reason], "preview": preview})
            return
        seen_vectors.append(embeddings[0])

    # 3. Giải thích: 1 lượt RAG cho cả nhóm; lỗi thì giữ giải thích LLM viết kèm (nếu có)
    explanations = [q.explanation for q in questions]
    # Thử 2 lần: một lượt lỗi (model trả sai số câu, quá tải) thì cả nhóm mất giải thích
    for attempt in range(2 if use_rag else 0):
        _raise_if_cancelled(check_cancel)
        try:
            result.llm_calls += 1
            texts, sources, model = await asyncio.to_thread(
                explain_group_with_rag,
                passage_text + (f"\n\n{_figure_text(item, layout)}" if with_graphic and item.graphic else ""),
                [{"content": q.content, "choices": c} for q, c in zip(questions, choice_sets)],
                part_code, sorted({code for q in questions for code in q.grammar_topic_codes}))
            result.models.add(model.removesuffix("-rag"))
            explanations = [with_sources(t, s) for t, s in zip(texts, sources)]
            break
        except Exception as exc:
            logger.warning("Không viết được giải thích RAG cho nhóm (lần %d): %s", attempt + 1, exc)

    # 4. Đoạn văn / bài nghe của nhóm
    audio_url = None
    if part_code in ("P3", "P4") and item.transcript:
        if part_code == "P3":
            audio_url = await generate_dialogue_audio(item.transcript, folder="passages")
        else:
            female = item.speaker_gender == "female"
            voice = (request.audio_config.voice_female or "en-US-JennyNeural") if female else (
                request.audio_config.voice_male or "en-US-GuyNeural")
            audio_url = await generate_audio_from_text(item.transcript, voice=voice, folder="passages")
        if not audio_url:  # bài nghe không có audio thì content-svc cũng từ chối: báo rõ lý do ở đây
            result.rejected.append({"stage": "check", "reasons": ["Không tạo được audio bài nghe (TTS lỗi)."],
                                    "preview": preview})
            return
    image_url = request.image_config.image_url if request.image_config.enabled else None
    if with_graphic and item.graphic:
        try:
            g = item.graphic
            svg = layout.render(g.labels, g.title) if layout else render_svg(g)
            image_url = await upload_svg(svg)
        except Exception as exc:
            logger.warning("Không tải được hình lên MinIO: %s", exc)
            result.rejected.append({"stage": "check", "reasons": ["Không lưu được hình (graphic)."], "preview": preview})
            return
    multi_doc = n_docs > 1
    type_code = item.passage_type_code if item.passage_type_code in type_codes else fallback_type
    passage_payload = {
        "content": passage_text if multi_doc else item.passage_content,
        "typeCode": None if multi_doc else type_code,
        "format": request.passage_format if part_code == "P7" else None,
        "transcript": item.transcript,
        "translation": _DOC_SEPARATOR.join(d.translation or "" for d in item.documents)
        if multi_doc and any(d.translation for d in item.documents) else item.translation,
        "audioUrl": audio_url,
        "imageUrl": image_url,
    }
    if multi_doc:
        passage_payload["documents"] = [{"type": d.type, "content": d.content, "translation": d.translation}
                                        for d in item.documents]
    if part_code == "P3":
        passage_payload["speakerCount"] = _count_speakers(item.transcript)

    # 5. Từng câu. Mọi câu Part 6 cần chủ đề khi duyệt: câu thiếu lấy chủ đề bối cảnh chung của nhóm
    vocab_fallback = next((c for q in questions for c in q.vocab_topic_codes), None)
    for k, (q, choices) in enumerate(zip(questions, choice_sets)):
        _raise_if_cancelled(check_cancel)
        grammar_ids, vocab_ids, format_ids = await _label_ids(q, part_code, None, vocab_fallback)
        q_audio = None
        if part_code in ("P3", "P4") and q.content:
            q_audio = await generate_audio_from_text(
                q.content, voice=request.audio_config.voice_female or "en-US-JennyNeural", folder="questions")
        payload: dict = {
            "partId": request.part_id,
            "questionTypeCode": "group",
            "content": q.content,
            "difficulty": q.difficulty if q.difficulty in ("easy", "medium", "hard") else request.difficulty,
            "explanation": explanations[k] or None,
            "translation": q.translation,
            "audioUrl": q_audio,
            "choices": choices,
            "grammarTopicIds": grammar_ids,
            "vocabTopicIds": vocab_ids,
            "questionFormatIds": format_ids,
            "passage": passage_payload,
            "passageGroupKey": f"item-{item_idx}",
        }
        if embeddings[k]:
            payload["embedding"] = embeddings[k]
        if dup_flag and k == 0:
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
