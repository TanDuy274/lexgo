"""
Schemas cho luồng sinh câu hỏi TOEIC bằng AI.

Phân chia:
  - GenerateQuestionRequest  : body của POST /generate/question (từ web-admin / admin trigger)
  - ChoiceLLM / QuestionLLM / PassageWithQuestionsLLM : structured output mà LLM phải trả về
  - GenerateJobResponse       : response trả về ngay sau khi nhận request (job_id để polling)
  - GenerateJobStatusResponse : response của GET /generate/job/{job_id}
"""
from __future__ import annotations

import uuid
from typing import Literal, Optional

from pydantic import BaseModel, Field


# ---------------------------------------------------------------------------
# 1. Request từ Admin / web-admin
# ---------------------------------------------------------------------------

class AudioGenerationConfig(BaseModel):
    """Cấu hình sinh audio (dùng cho P2/P3/P4). Mặc định tắt."""
    enabled: bool = False
    tts_provider: str = "azure"   # azure | google
    # Cho P3/P4 hội thoại nhiều giọng
    voice_male: Optional[str] = "en-US-GuyNeural"
    voice_female: Optional[str] = "en-US-JennyNeural"


class ImageGenerationConfig(BaseModel):
    """Cấu hình nguồn ảnh cho P1. Mặc định tắt."""
    enabled: bool = False
    mode: str = "upload"   # upload (admin tự upload) | ai (AI image gen)
    image_url: Optional[str] = None   # Dùng khi mode='upload', admin cung cấp URL sẵn
    # mode='stock' (Unsplash): image_url là URL hotlink của Unsplash; ghi công lưu cùng câu, download_location
    # được gọi khi lô chạy (ảnh được dùng), theo điều khoản Unsplash API
    credit: Optional[dict] = None
    download_location: Optional[str] = None


class GenerateQuestionRequest(BaseModel):
    """
    Body của POST /generate/question.
    Admin chọn Part, độ khó, topic, số câu → AI sẽ sinh và lưu vào ngân hàng (pending).
    """
    exam_id: int = Field(description="ID kỳ thi (1 = TOEIC)")
    part_id: int = Field(description="ID của Part (1-7 với TOEIC LR)")
    part_code: str = Field(description="Mã Part để dùng trong prompt, ví dụ 'P5', 'P6', 'P7'")
    count: int = Field(default=5, ge=1, le=20, description="Số câu hỏi (P1/P2/P5) hoặc số passage (P3/P4/P6/P7) cần sinh")
    difficulty: str = Field(default="medium", pattern="^(easy|medium|hard)$")
    grammar_topic_ids: list[int] = Field(default=[], description="IDs của GrammarTopic muốn tập trung")
    vocab_topic_ids: list[int] = Field(default=[], description="IDs của VocabTopic muốn tập trung")
    question_format_ids: list[int] = Field(default=[], description="IDs của QuestionFormat (dạng bài)")
    style_notes: Optional[str] = Field(None, description="Ghi chú phong cách thêm cho LLM (tùy chọn)")
    # Cho passage parts (P3/P4/P6/P7)
    questions_per_passage: int = Field(default=3, ge=2, le=5, description="Số câu hỏi mỗi passage (chỉ áp dụng với P6/P7, P3/P4 cố định 3)")
    passage_type_id: Optional[int] = Field(None, description="ID của PassageType muốn sinh (nếu muốn chỉ định loại đoạn văn)")
    passage_format: str = Field(default="single", pattern="^(single|double|triple)$", description="Định dạng Passage cho P7 (single/double/triple)")
    audio_config: AudioGenerationConfig = Field(default_factory=AudioGenerationConfig)
    image_config: ImageGenerationConfig = Field(default_factory=ImageGenerationConfig)
    # Người kích hoạt — sẽ dùng để trace trong audit log
    requested_by: Optional[uuid.UUID] = None

    # Lô sinh (docs/api-contracts/ai-generation.md)
    pool: Literal["exam", "practice"] = Field(
        "practice", description="Kho đích: practice (Kho luyện tập) | exam (Kho đề thi, đề đo năng lực)")
    source_page: Optional[str] = Field(
        None, max_length=20, description="Nơi bấm sinh: practice_pool | exam_pool | test_builder | bank | overview")
    test_id: Optional[uuid.UUID] = Field(None, description="Đề đang ráp khi sinh từ trình dựng đề")
    question_format: Optional[Literal[
        "grammar", "vocabulary",
        "wh-question", "yes-no-question", "tag-negative-question", "choice-question", "request-suggestion", "statement",
        "main-idea", "detail", "inference", "implied-meaning",
    ]] = Field(
        None, description="Part 5: câu ngữ pháp hay từ vựng. Part 2: sinh đúng 1 dạng câu (bỏ trống = trộn các dạng). "
                          "Part 3/4: mỗi nhóm có ít nhất 1 câu dạng này (dạng graphic đi qua with_graphic)")
    speaker_count: Optional[Literal[2, 3]] = Field(
        None, description="Part 3: số người nói của hội thoại (bỏ trống = 2 hoặc 3 tùy AI)")
    rag_explanation: bool = Field(True, description="Giải thích qua RAG có nguồn (1 lượt AI mỗi câu lẻ / nhóm)")
    with_graphic: bool = Field(False, description="P3/P4: mỗi nhóm kèm 1 hình (bảng / biểu đồ) và 1 câu 'Look at the graphic'")


class QuestionToMerge(BaseModel):
    order_no: int
    content: str

class PassageToMerge(BaseModel):
    passage_id: str
    intro_text: str
    original_audio_url: str
    questions: list[QuestionToMerge] = []

class GenerateTestAudioRequest(BaseModel):
    test_id: str
    passages: list[PassageToMerge]

class GenerateVocabularyRequest(BaseModel):
    # Action type controls the flow: magic_fill, extract_from_test, generate
    action_type: str = Field(default="magic_fill")
    
    # Used for magic_fill
    word: Optional[str] = None
    
    # Used for extract_from_test
    test_id: Optional[str] = None
    part_id: Optional[int] = None # Lấy từ part cụ thể, nếu None thì lấy toàn bộ
    # Bộ từ của đề: giữ cả từ đã có trong kho (đánh dấu in_bank) thay vì bỏ đi
    include_existing: bool = False
    # Đề nhiều kỹ năng (Full / Mini): chỉ lấy phần Nghe (Part 1–4) hoặc Đọc (Part 5–7) → bộ Nghe / bộ Đọc
    skill: Optional[str] = None
    
    # Used for generate
    topic_ids: Optional[list[int]] = None
    count: Optional[int] = 10
    difficulty: Optional[str] = None

class VocabularyAudioItem(BaseModel):
    id: str
    word: str
    language: str = "en"

class GenerateVocabularyAudioRequest(BaseModel):
    items: list[VocabularyAudioItem]

# ---------------------------------------------------------------------------
# 2. Structured Output mà LLM bắt buộc trả về
#    Dùng response_format={"type":"json_object"} + validate bằng Pydantic
# ---------------------------------------------------------------------------

class RelatedWordLLM(BaseModel):
    """Từ liên quan (họ từ / đồng nghĩa / trái nghĩa), kèm nghĩa để học viên học luôn."""
    word: str
    part_of_speech: Optional[str] = None
    meaning_vi: str = ""


class CollocationLLM(BaseModel):
    """Cụm từ hay đi kèm (vd. 'carry out', 'heavy box')."""
    phrase: str
    meaning_vi: str = ""


class VocabularyLLM(BaseModel):
    word: str
    meaning_vi: str
    meaning_en: str
    part_of_speech: str
    # Phiên âm IPA theo giọng (tiếng Anh); `pronunciation` (cũ) chỉ còn là dự phòng nếu LLM trả kiểu cũ.
    # `vocabulary_generator._clean` gom lại thành pronunciation_variants { us, uk } cho content-svc.
    pronunciation_us: str = ""
    pronunciation_uk: str = ""
    pronunciation: str = ""
    example_sentence: str
    example_translation: str = ""
    difficulty: str
    topic_id: Optional[int] = None
    word_family: list[RelatedWordLLM] = []
    synonyms: list[RelatedWordLLM] = []
    antonyms: list[RelatedWordLLM] = []
    collocations: list[CollocationLLM] = []
    is_valid: bool = Field(default=True, description="False nếu từ vựng không hợp lệ hoặc không có thật")
    suggested_word: Optional[str] = Field(default=None, description="Từ vựng đúng được gợi ý nếu từ gốc bị sai chính tả")


class GenerateVocabularyBatchLLM(BaseModel):
    items: list[VocabularyLLM] = Field(description="Danh sách các từ vựng được sinh ra hoặc trích xuất")


class ChoiceLLM(BaseModel):
    """Một lựa chọn đáp án (A/B/C/D)."""
    label: str = Field(description="Nhãn đáp án: A, B, C hoặc D")
    content: str = Field(description="Nội dung của lựa chọn này (tuyệt đối KHÔNG ghi lại nhãn A/B/C/D ở đầu)")
    is_correct: bool = Field(description="True nếu đây là đáp án đúng — chỉ ĐÚNG 1 choice được True")


class QuestionLLM(BaseModel):
    """Một câu hỏi trắc nghiệm hoàn chỉnh do LLM sinh."""
    content: str = Field(description="Nội dung câu hỏi tiếng Anh")
    translation: Optional[str] = Field(None, description="Dịch nghĩa tiếng Việt của nội dung câu hỏi")
    explanation: str = Field("", description="Giải thích tại sao đáp án đúng là đúng, bằng tiếng Việt")
    difficulty: str = Field(description="easy | medium | hard")
    choices: list[ChoiceLLM] = Field(description="Danh sách 4 lựa chọn A/B/C/D, đúng 1 cái")
    grammar_topic_codes: list[str] = Field(
        default=[],
        description="Danh sách code của grammar topic liên quan, vd: ['verb_tense', 'relative_clause']",
    )
    vocab_topic_codes: list[str] = Field(
        default=[],
        description="Danh sách code của vocab topic liên quan, vd: ['business', 'travel']",
    )
    question_format_codes: list[str] = Field(
        default=[],
        description="Danh sách code của định dạng câu hỏi (question format), vd: ['main-idea', 'detail', 'grammar-tense']",
    )


class DocumentLLM(BaseModel):
    """Một văn bản trong bộ Part 7 đôi / ba."""
    type: str = Field(description="Loại văn bản: email | letter | memo | notice | article | advertisement | form | "
                                  "invoice | schedule | web-page | review | information | flyer | coupon | pamphlet…")
    content: str = Field(description="Nội dung văn bản tiếng Anh (Markdown đơn giản)")
    translation: Optional[str] = Field(None, description="Bản dịch tiếng Việt của văn bản này")


class GraphicLLM(BaseModel):
    """Dữ liệu hình Part 3/4; ai-svc tự vẽ (chữ trong hình luôn khớp dữ liệu câu hỏi dựa vào)."""
    kind: Literal["table", "bar_chart", "pie_chart", "line_chart", "area_row", "room_plan", "street_map"] = Field(
        description="table = bảng / lịch / danh mục; bar_chart = biểu đồ cột; pie_chart = biểu đồ tròn (%); "
                    "line_chart = biểu đồ đường theo mốc thời gian; area_row / room_plan / street_map = sơ đồ vị trí "
                    "do ai-svc bày sẵn, chỉ điền tên các ô vào labels")
    title: str = Field(description="Tiêu đề ngắn của hình, vd. 'Weekly Schedule', 'Survey Results'")
    columns: list[str] = Field(default=[], description="table: tên các cột (2–4 cột)")
    rows: list[list[str]] = Field(
        default=[], description="table: các dòng (3–6 dòng), mỗi dòng đủ số ô bằng số cột")
    labels: list[str] = Field(default=[], description="bar_chart / pie_chart / line_chart: nhãn (3–8); sơ đồ vị trí: "
                                                      "tên các ô S1, S2… theo thứ tự đã bày")
    values: list[float] = Field(default=[], description="giá trị tương ứng từng nhãn; pie_chart: phần trăm, tổng = 100")
    unit: Optional[str] = Field(None, description="bar_chart / line_chart: đơn vị trục giá trị, vd. 'Sign-ups'")


class PassageWithQuestionsLLM(BaseModel):
    """
    Một passage kèm câu hỏi — dùng cho P6 (đoạn ngắn, 4 câu) và P7 (đoạn dài, 2-5 câu).
    Với P5 (fill-in-blank không có passage chung), passage_content là rỗng.
    """
    passage_content: Optional[str] = Field(
        None,
        description="Nội dung đoạn văn/email/notice/hội thoại. Để trống với P5.",
    )
    passage_type_code: Optional[str] = Field(
        None,
        description="Loại đoạn văn: email | notice | article | advertisement | conversation | memo | report. Để trống với P5.",
    )
    transcript: Optional[str] = Field(
        None,
        description="Script hội thoại/độc thoại đầy đủ (dùng cho P2/P3/P4 — sẽ chuyển thành audio sau).",
    )
    translation: Optional[str] = Field(
        None,
        description="Bản dịch tiếng Việt của toàn bộ nội dung đoạn văn (passage_content) hoặc đoạn hội thoại (transcript).",
    )
    graphic: Optional[GraphicLLM] = Field(None, description="CHỈ Part 3/4 khi được yêu cầu kèm hình")
    speaker_gender: Optional[Literal["male", "female"]] = Field(
        None, description="CHỈ Part 4: giới tính người nói (để chọn giọng đọc khớp tên người nói tự giới thiệu)")
    documents: Optional[list[DocumentLLM]] = Field(
        None, description="CHỈ dùng cho Part 7 đôi / ba: 2 hoặc 3 văn bản; khi đó passage_content = null.")
    questions: list[QuestionLLM] = Field(description="Danh sách câu hỏi thuộc passage này")


class GenerationOutputLLM(BaseModel):
    """Root object mà LLM phải trả về."""
    items: list[PassageWithQuestionsLLM] = Field(
        description="Danh sách các nhóm passage + câu hỏi. P5 mỗi item = 1 câu. P6/P7 mỗi item = 1 passage nhiều câu."
    )


# ---------------------------------------------------------------------------
# 3. Response của endpoint generation
# ---------------------------------------------------------------------------

class GenerateBatchRequest(BaseModel):
    """Đợt nhiều lô cho một đề đang ráp: mỗi lô là một yêu cầu sinh như POST /generate/question."""
    test_id: uuid.UUID
    lots: list[GenerateQuestionRequest] = Field(min_length=1, max_length=40)


class GenerateJobResponse(BaseModel):
    """Trả ngay sau POST /generate/question — client dùng job_id để polling."""
    job_id: uuid.UUID
    status: str = "queued"
    message: str = "Yêu cầu sinh câu hỏi đã được xếp hàng. Dùng job_id để theo dõi tiến độ."


class GenerateJobStatusResponse(BaseModel):
    """Response của GET /generate/job/{job_id}."""
    job_id: uuid.UUID
    job_type: str
    status: str                         # queued | processing | done | failed
    created_at: Optional[str] = None
    finished_at: Optional[str] = None
    created_question_ids: list[str] = Field(default=[], description="Danh sách ID của các câu hỏi được tạo ra (nếu job_type=generate_question)")
    vocabulary_data: Optional[dict] = Field(None, description="Dữ liệu từ vựng được sinh ra (nếu job_type=generate_vocabulary và action=magic_fill)")
    vocabulary_list_data: Optional[list[dict]] = Field(None, description="Danh sách dữ liệu từ vựng (nếu job_type=generate_vocabulary và action=extract/generate)")
    error_message: Optional[str] = None
    # Lô sinh câu (docs/api-contracts/ai-generation.md)
    pool: Optional[str] = None
    source_page: Optional[str] = None
    test_id: Optional[str] = None
    requested_by: Optional[str] = None
    request: Optional[dict] = None
    result: Optional[dict] = None
    rejected: list[dict] = Field(default=[], description="Câu / nhóm bị loại: stage (check | duplicate | save), reasons, preview")
    duplicates: list[dict] = Field(default=[], description="Câu đã lưu nhưng khá giống câu có sẵn, để người duyệt xem")
