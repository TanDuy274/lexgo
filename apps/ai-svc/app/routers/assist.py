"""
AI hỗ trợ trình soạn câu hỏi ở admin:
- /assist/labels       gợi ý độ khó, chủ đề, dạng câu (chỉ chọn trong danh mục admin gửi lên)
- /assist/explanation  viết giải thích tiếng Việt dựa trên kho tri thức (RAG), kèm nguồn
- /assist/tts          tạo audio từ transcript theo Part (edge-tts, mỗi người nói một giọng)
- /assist/label-feedback  ghi người duyệt giữ / sửa nhãn AI → tỉ lệ cho báo cáo
Chỉ admin / content_manager gọi được (JWT qua gateway).
"""
import json
import logging
import os
import re

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.core.config import settings
from app.core.database import get_db
from app.core.llm_client import llm_client
from app.models.ai import AiLabelFeedback
from app.services.tts_service import (
    generate_audio_from_text,
    generate_audio_with_pauses,
    generate_dialogue_audio,
)

logger = logging.getLogger(__name__)
router = APIRouter()
CONTENT_SVC_URL = os.getenv("CONTENT_SVC_URL", "http://content-svc:3002")


def require_staff(user: dict = Depends(get_current_user)) -> dict:
    if not {"admin", "content_manager"} & set(user.get("roles") or []):
        raise HTTPException(status_code=403, detail="Chỉ người soạn nội dung được dùng AI hỗ trợ soạn câu")
    return user


class Choice(BaseModel):
    label: str
    content: str = ""
    isCorrect: bool = False


class Option(BaseModel):
    id: int
    name: str
    code: str | None = None


class DraftQuestion(BaseModel):
    """Câu đang soạn (chưa cần lưu) + ngữ cảnh nhóm nếu có."""
    part: str = Field(pattern=r"^P[1-7]$")
    content: str = ""
    choices: list[Choice] = []
    passage: str | None = None
    transcript: str | None = None
    # Mã chủ đề ngữ pháp đã gắn cho câu: RAG lấy trước tài liệu cùng chủ đề
    grammarTopicCodes: list[str] = []


def _question_text(q: DraftQuestion) -> str:
    choices = "\n".join(
        f"({c.label}) {c.content}{'  ← đáp án đúng' if c.isCorrect else ''}" for c in q.choices
    )
    context = ""
    if q.transcript:
        context += f"Transcript bài nghe:\n{q.transcript[:3000]}\n\n"
    if q.passage:
        context += f"Đoạn văn:\n{q.passage[:3000]}\n\n"
    return f"TOEIC {q.part}\n{context}Câu hỏi: {q.content or '(không in, xem đáp án)'}\nĐáp án:\n{choices}"


# ── Gợi ý nhãn ────────────────────────────────────────────────────────────────

class LabelRequest(DraftQuestion):
    grammar: list[Option] = []
    vocab: list[Option] = []
    formats: list[Option] = []


class LabelSuggestion(BaseModel):
    difficulty: str | None = None
    grammarTopicIds: list[int] = []
    vocabTopicIds: list[int] = []
    questionFormatIds: list[int] = []
    confidence: int = 0
    reason: str = ""


LABEL_PROMPT = """Bạn là chuyên gia ra đề TOEIC. Gắn nhãn cho câu hỏi theo danh mục cho sẵn.
Chỉ chọn id có trong danh mục; không chắc thì để trống. Trả JSON đúng dạng:
{"difficulty": "easy|medium|hard", "grammarTopicIds": [id], "vocabTopicIds": [id],
 "questionFormatIds": [id], "confidence": 0-100, "reason": "1-2 câu tiếng Việt vì sao"}
Độ khó theo thang TOEIC: easy ~ mục tiêu dưới 500, medium ~ 500-750, hard ~ trên 750.
Part 5/6 phải có ít nhất 1 chủ đề ngữ pháp hoặc từ vựng."""


@router.post("/labels", response_model=LabelSuggestion)
def suggest_labels(req: LabelRequest, _user: dict = Depends(require_staff)):
    menu = {
        "grammar": [o.model_dump() for o in req.grammar],
        "vocab": [o.model_dump() for o in req.vocab],
        "formats": [o.model_dump() for o in req.formats],
    }
    user_prompt = f"{_question_text(req)}\n\nDanh mục:\n{json.dumps(menu, ensure_ascii=False)}"
    try:
        raw = json.loads(llm_client.generate_json(LABEL_PROMPT, user_prompt))
    except Exception as e:  # LLM lỗi / hết hạn mức → báo rõ cho người soạn
        logger.warning("suggest_labels lỗi: %s", e)
        raise HTTPException(status_code=502, detail="AI chưa gợi ý được nhãn, thử lại sau.")

    def keep(ids, options):
        allowed = {o.id for o in options}
        return [int(i) for i in (ids or []) if isinstance(i, (int, str)) and str(i).isdigit() and int(i) in allowed]

    diff = raw.get("difficulty")
    try:
        confidence = float(raw.get("confidence") or 0)
    except (TypeError, ValueError):
        confidence = 0
    if 0 < confidence <= 1:  # một số model trả thang 0-1
        confidence *= 100
    return LabelSuggestion(
        difficulty=diff if diff in ("easy", "medium", "hard") else None,
        grammarTopicIds=keep(raw.get("grammarTopicIds"), req.grammar),
        vocabTopicIds=keep(raw.get("vocabTopicIds"), req.vocab),
        questionFormatIds=keep(raw.get("questionFormatIds"), req.formats),
        confidence=max(0, min(100, round(confidence))),
        reason=str(raw.get("reason") or "")[:500],
    )


# ── Viết giải thích (RAG) ─────────────────────────────────────────────────────

class ExplanationDraft(BaseModel):
    explanation: str
    sources: list[str] = []


EXPLAIN_PROMPT = """Bạn là gia sư TOEIC. Viết giải thích tiếng Việt (3-5 câu) vì sao đáp án đúng là đúng
và vì sao các phương án còn lại sai (bẫy gì). Dựa vào "Kiến thức tham khảo" nếu phù hợp,
không bịa quy tắc. Không nhắc số thứ tự câu trong đề."""


def _search_knowledge(text: str, part: str, topic_codes: list[str], limit: int = 3) -> list[dict]:
    """Quy tắc / chiến thuật đã duyệt đủ gần câu hỏi (content-svc tự cắt theo ngưỡng khoảng cách)."""
    try:
        vector = llm_client.embed(text)
        res = httpx.post(
            f"{CONTENT_SVC_URL}/internal/knowledge-base/search",
            json={"vector": vector, "limit": limit, "parts": [int(part[1])],
                  "kinds": ["grammar", "strategy", "vocabulary"], "topicCodes": topic_codes},
            headers={"X-Internal-Secret": settings.internal_secret},
            timeout=10.0,
        )
        return res.json() if res.status_code == 200 else []
    except Exception as e:
        logger.warning("Truy xuất kho tri thức lỗi: %s", e)
        return []


@router.post("/explanation", response_model=ExplanationDraft)
def draft_explanation(req: DraftQuestion, _user: dict = Depends(require_staff)):
    if not any(c.isCorrect for c in req.choices):
        raise HTTPException(status_code=400, detail="Chọn đáp án đúng trước khi nhờ AI viết giải thích.")
    question = _question_text(req)
    rules = _search_knowledge(
        f"{req.content}\n" + " ".join(f"({c.label}) {c.content}" for c in req.choices),
        req.part,
        req.grammarTopicCodes,
    )
    context = "\n".join(f"- {r['title']}: {r['content']}" for r in rules)
    user_prompt = f"{question}\n\nKiến thức tham khảo:\n{context or '(không có)'}"
    try:
        text = llm_client.generate(EXPLAIN_PROMPT, user_prompt)
    except Exception as e:
        logger.warning("draft_explanation lỗi: %s", e)
        raise HTTPException(status_code=502, detail="AI chưa viết được giải thích, thử lại sau.")
    return ExplanationDraft(explanation=text.strip(), sources=[r["title"] for r in rules])


# ── Tạo audio (TTS) ───────────────────────────────────────────────────────────

class TtsRequest(BaseModel):
    part: str = Field(pattern=r"^P[1-4]$")
    transcript: str | None = None
    content: str | None = None
    choices: list[Choice] = []


class TtsResult(BaseModel):
    audioUrl: str


@router.post("/tts", response_model=TtsResult)
async def text_to_speech(req: TtsRequest, _user: dict = Depends(require_staff)):
    """Part 1: đọc 4 câu mô tả; Part 2: câu hỏi + 3 câu trả lời; Part 3: hội thoại nhiều giọng;
    Part 4: bài nói một giọng. Số câu / lời dẫn do hệ thống ghép theo vị trí trong đề, không đọc ở đây."""
    if req.part in ("P1", "P2"):
        parts = ([req.content] if req.part == "P2" and req.content else []) + [
            f"{c.label}. {c.content}" for c in req.choices if c.content.strip()
        ]
        if len(parts) < (3 if req.part == "P2" else 4):
            raise HTTPException(status_code=400, detail="Điền đủ nội dung các đáp án trước khi tạo audio.")
        url = await generate_audio_with_pauses(parts, pause_ms=1200, folder="questions")
    elif req.part == "P3":
        if not req.transcript or not re.search(r"^\s*[WM]\d?\s*:", req.transcript, re.M):
            raise HTTPException(status_code=400, detail="Transcript Part 3 cần mỗi lượt nói bắt đầu bằng W: / M:.")
        url = await generate_dialogue_audio(req.transcript, folder="passages")
    else:
        if not (req.transcript or "").strip():
            raise HTTPException(status_code=400, detail="Chưa có transcript bài nói.")
        url = await generate_audio_from_text(req.transcript, folder="passages")
    if not url:
        raise HTTPException(status_code=502, detail="Tạo audio không thành công, thử lại sau.")
    return TtsResult(audioUrl=url)


# ── Ghi nhận giữ / sửa nhãn AI ────────────────────────────────────────────────

class LabelSet(BaseModel):
    difficulty: str | None = None
    grammarTopicIds: list[int] = []
    vocabTopicIds: list[int] = []
    questionFormatIds: list[int] = []


class LabelFeedback(BaseModel):
    questionId: str
    part: str
    suggested: LabelSet
    final: LabelSet


@router.post("/label-feedback")
def label_feedback(body: LabelFeedback, user: dict = Depends(require_staff), db: Session = Depends(get_db)):
    s, f = body.suggested, body.final
    same = lambda a, b: sorted(a) == sorted(b)  # noqa: E731
    db.add(
        AiLabelFeedback(
            question_id=body.questionId,
            user_id=user.get("sub"),
            part=body.part,
            suggested=s.model_dump(),
            final=f.model_dump(),
            kept_difficulty=s.difficulty == f.difficulty,
            kept_topics=same(s.grammarTopicIds, f.grammarTopicIds) and same(s.vocabTopicIds, f.vocabTopicIds),
            kept_formats=same(s.questionFormatIds, f.questionFormatIds),
        )
    )
    db.commit()
    return {"ok": True}


@router.get("/label-feedback/stats")
def label_feedback_stats(_user: dict = Depends(require_staff), db: Session = Depends(get_db)):
    """Tỉ lệ người duyệt giữ nguyên nhãn AI (thay cho đánh giá gắn tay E3)."""
    total = db.query(func.count(AiLabelFeedback.id)).scalar() or 0
    if not total:
        return {"total": 0}

    def rate(col):
        kept = db.query(func.count(AiLabelFeedback.id)).filter(col.is_(True)).scalar() or 0
        return round(kept * 100 / total, 1)

    return {
        "total": total,
        "keptDifficulty": rate(AiLabelFeedback.kept_difficulty),
        "keptTopics": rate(AiLabelFeedback.kept_topics),
        "keptFormats": rate(AiLabelFeedback.kept_formats),
    }
