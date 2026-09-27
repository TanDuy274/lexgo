"""
AI Coach (docs/api-contracts/coach-and-explain.md §1–2): trợ lý học TOEIC trả lời dựa trên số liệu thật
của người học, lấy bằng tool-calling tới analytics-svc (/me/*) và content-svc (tạo bài luyện).

Tiết kiệm lượt LLM (key free giới hạn lượt/ngày theo model):
- tối đa 3 vòng; vòng 1 BẮT BUỘC gọi tool (được gọi nhiều tool một lúc), vòng cuối BẮT BUỘC trả lời,
  thường chỉ tốn 2 lượt / câu hỏi;
- kết quả tool rút gọn trước khi đưa vào prompt;
- cache 10 phút theo (người dùng, hội thoại);
- LLM lỗi / hết lượt → trả lời bằng template từ /me/next-actions (fallback, không tốn lượt).
Tool gọi các service bằng chính bearer token của người dùng, không truyền user_id tùy ý.
"""
import json
import logging
import os
import time
import uuid
from datetime import date
from typing import Literal, Optional
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.core.config import settings
from app.core.database import get_db
from app.core.llm_client import llm_client
from app.models.ai import RecommendationLog

logger = logging.getLogger(__name__)
router = APIRouter()

CONTENT_SVC_URL = os.getenv("CONTENT_SVC_URL", "http://content-svc:3002")
MAX_ROUNDS = 3
CACHE_TTL = 600
PART_NAMES = {1: "Mô tả tranh", 2: "Hỏi – đáp", 3: "Hội thoại", 4: "Bài nói",
              5: "Hoàn thành câu", 6: "Hoàn thành đoạn văn", 7: "Đọc hiểu"}
DIFFICULTY_VI = {"easy": "Dễ", "medium": "Vừa", "hard": "Khó"}


# ─── Schema ──────────────────────────────────────────────────

class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=2000)


class CoachContext(BaseModel):
    target_score: Optional[int] = None
    target_date: Optional[str] = None


class ChatRequest(BaseModel):
    messages: list[ChatMessage] = Field(min_length=1, max_length=20)
    context: CoachContext = CoachContext()


class ToolTrace(BaseModel):
    tool: str
    args: dict
    ok: bool
    duration_ms: int


class CoachAction(BaseModel):
    type: Literal["open_practice", "open_link"]
    label: str
    href: str
    test_id: Optional[str] = None
    recommendation_id: Optional[str] = None


class ChatResponse(BaseModel):
    reply: str
    tool_trace: list[ToolTrace] = []
    actions: list[CoachAction] = []
    fallback: bool = False
    model_used: Optional[str] = None


# ─── Tools ───────────────────────────────────────────────────

TOOLS = [
    {"type": "function", "function": {
        "name": "get_skill_mastery",
        "description": "Mức thành thạo (%) của người học theo 7 Part TOEIC và theo chủ đề ngữ pháp, kèm thay đổi 7 ngày.",
        "parameters": {"type": "object", "properties": {}}}},
    {"type": "function", "function": {
        "name": "get_error_profile",
        "description": "Phân loại lỗi gần đây: hổng kiến thức, sơ suất, đoán/ẩu, đúng nhưng chậm; theo Part; lỗi lặp lại.",
        "parameters": {"type": "object", "properties": {
            "days": {"type": "integer", "description": "Số ngày gần đây, mặc định 30"}}}}},
    {"type": "function", "function": {
        "name": "get_next_actions",
        "description": "Gợi ý nên luyện gì tiếp (đã xếp ưu tiên), kèm lý do và độ khó gợi ý.",
        "parameters": {"type": "object", "properties": {}}}},
    {"type": "function", "function": {
        "name": "get_score_prediction",
        "description": "Dự đoán điểm TOEIC hiện tại (khoảng tin cậy, Listening/Reading) và khoảng cách tới mục tiêu.",
        "parameters": {"type": "object", "properties": {}}}},
    {"type": "function", "function": {
        "name": "create_targeted_practice",
        "description": "Tạo bài luyện 10 câu cho một Part hoặc chủ đề ngữ pháp (lấy id từ get_next_actions / get_skill_mastery).",
        "parameters": {"type": "object", "properties": {
            "topic_type": {"type": "string", "enum": ["part", "grammar"]},
            "topic_id": {"type": "integer"},
            "topic_name": {"type": "string"},
            "difficulty": {"type": "string", "enum": ["easy", "medium", "hard"]},
            "n": {"type": "integer", "description": "Số câu, mặc định 10"},
        }, "required": ["topic_type", "topic_id", "topic_name"]}}},
]


class Tools:
    """Thực thi tool bằng bearer token của người dùng; kết quả rút gọn để tiết kiệm token."""

    def __init__(self, bearer: str, context: CoachContext):
        self.headers = {"Authorization": bearer}
        self.context = context
        self.created: list[dict] = []  # bài luyện đã tạo trong lượt này
        self.memo: dict[str, object] = {}

    def _get(self, path: str, params: dict | None = None):
        r = httpx.get(f"{settings.analytics_svc_url}/me{path}", params=params, headers=self.headers, timeout=10)
        r.raise_for_status()
        return r.json()

    def get_skill_mastery(self, **_):
        m = self._get("/mastery")
        slim = lambda d: {"id": d["dimension_id"], "name": d["name"], "mastery_pct": round(d["mastery_pct"]),  # noqa: E731
                          "n_answers": d["n_answers"], "trend_7d": d.get("trend_7d")}
        return {"overall": m.get("overall"), "parts": [slim(p) for p in m.get("parts", [])],
                "grammar_topics": [slim(g) for g in m.get("grammar_topics", [])]}

    def get_error_profile(self, days: int = 30, **_):
        e = self._get("/error-profile", {"days": days})
        return {"days": e["days"], "total_errors": e["total_errors"], "distribution": e["distribution"],
                "recurring": e.get("recurring", [])[:5]}

    def get_next_actions(self, **_):
        a = self._get("/next-actions")
        return [{"dimension_type": x["dimension_type"], "id": x["dimension_id"], "name": x["name"],
                 "mastery_pct": round(x["mastery_pct"]), "reasons": x["reasons"],
                 "suggested_difficulty": x["suggested"]["difficulty"]} for x in a.get("actions", [])[:3]]

    def get_score_prediction(self, **_):
        params = {"target": self.context.target_score} if self.context.target_score else None
        p = self._get("/prediction", params)
        return {k: p.get(k) for k in ("total", "listening", "reading", "confidence", "n_answers",
                                       "target_score", "gap_to_target")}

    def create_targeted_practice(self, topic_type: str, topic_id: int, topic_name: str,
                                 difficulty: str | None = None, n: int = 10, **_):
        body = {"topicType": topic_type, "topicId": topic_id, "topicName": topic_name, "limit": min(max(n, 5), 20)}
        if difficulty:
            body["difficulty"] = difficulty
        r = httpx.post(f"{CONTENT_SVC_URL}/tests/generate-targeted", json=body, headers=self.headers, timeout=20)
        r.raise_for_status()
        test_id = r.json()["testId"]
        self.created.append({"test_id": test_id, "name": topic_name, "difficulty": difficulty, "n": body["limit"]})
        return {"test_id": test_id, "created": True}

    def run(self, name: str, args: dict, trace: list[ToolTrace]):
        # Tool đọc dữ liệu gọi lại cùng tham số (vd. fallback sau vòng 1) → dùng kết quả cũ
        memo_key = name + json.dumps(args, sort_keys=True)
        if name != "create_targeted_practice" and memo_key in self.memo:
            return self.memo[memo_key]
        t0 = time.monotonic()
        try:
            if name not in {t["function"]["name"] for t in TOOLS}:
                raise ValueError(f"tool lạ: {name}")
            result, ok = getattr(self, name)(**args), True
        except Exception as e:  # tool lỗi → báo cho LLM biết, không làm hỏng cả lượt
            logger.warning("Coach tool %s lỗi: %s", name, e)
            result, ok = {"error": "Không lấy được dữ liệu"}, False
        trace.append(ToolTrace(tool=name, args=args, ok=ok, duration_ms=int((time.monotonic() - t0) * 1000)))
        if ok:
            self.memo[memo_key] = result
        return result


# ─── Hội thoại ───────────────────────────────────────────────

def system_prompt(ctx: CoachContext) -> str:
    goal = ""
    if ctx.target_score:
        goal = f"Mục tiêu của người học: {ctx.target_score} điểm"
        goal += f", thi ngày {ctx.target_date}." if ctx.target_date else "."
    return f"""Bạn là AI Coach của Lexgo, trợ lý luyện thi TOEIC Listening & Reading. Hôm nay là {date.today().isoformat()}.
{goal}
Quy tắc:
- Chỉ nói về số liệu lấy từ tool; không bịa số. Thiếu dữ liệu thì nói rõ và gợi ý làm bài để có dữ liệu.
- Trả lời tiếng Việt, ngắn gọn (tối đa khoảng 120 từ), dùng Markdown đơn giản (in đậm, gạch đầu dòng).
- Luôn kết thúc bằng MỘT hành động cụ thể. Khi người học hỏi nên học gì / muốn luyện, GỌI LUÔN
  create_targeted_practice cho mục ưu tiên nhất (id và độ khó lấy từ get_next_actions), không hỏi lại
  người học có muốn luyện không; nút mở bài luyện sẽ hiện dưới câu trả lời.
- Mức thành thạo là ước lượng, không phải điểm ETS chính thức.
- Câu hỏi ngoài việc học TOEIC: từ chối lịch sự và quay lại việc học."""


_cache: dict[str, tuple[float, ChatResponse]] = {}


def _cache_key(user_id: str, req: ChatRequest) -> str:
    return user_id + json.dumps([m.model_dump() for m in req.messages], ensure_ascii=False) + req.context.model_dump_json()


def _log_recommendation(db: Session, user_id: str, test_id: str, reason: str) -> str:
    rec = RecommendationLog(user_id=uuid.UUID(user_id), recommended_test_id=uuid.UUID(test_id), reason=reason[:1000])
    db.add(rec)
    db.commit()
    return str(rec.id)


def _practice_actions(tools: Tools, db: Session, user_id: str, reply: str) -> list[CoachAction]:
    actions = []
    for c in tools.created:
        label = f"Luyện {c['n']} câu {c['name']}" + (f" · {DIFFICULTY_VI[c['difficulty']]}" if c.get("difficulty") else "")
        actions.append(CoachAction(
            type="open_practice", label=label, test_id=c["test_id"],
            href=f"/exam/{c['test_id']}?mode=practice&scope=targeted",
            recommendation_id=_log_recommendation(db, user_id, c["test_id"], reply)))
    return actions


def _display_name(top: dict) -> str:
    if top["dimension_type"] == "part":
        return f"Part {top['id']} · {PART_NAMES.get(top['id'], '')}"
    return top["name"]


def _link_action(top: dict) -> CoachAction:
    """Nút mở trang luyện theo chủ đề (trang này tự tạo bài) cho một gợi ý của next-actions."""
    kind = "part" if top["dimension_type"] == "part" else "grammar"
    href = "/practice/targeted?" + urlencode({"type": kind, "id": top["id"], "name": top["name"],
                                              "n": 10, "difficulty": top["suggested_difficulty"]})
    return CoachAction(type="open_link", label=f"Luyện 10 câu {_display_name(top)}", href=href)


def _fallback(tools: Tools, trace: list[ToolTrace]) -> ChatResponse:
    """Không gọi được LLM: trả lời bằng template từ next-actions (không tốn lượt)."""
    actions_data = tools.run("get_next_actions", {}, trace)
    if not isinstance(actions_data, list) or not actions_data:
        return ChatResponse(
            reply="AI Coach đang tạm bận. Bạn hãy làm vài bài luyện để hệ thống có đủ dữ liệu gợi ý nhé.",
            tool_trace=trace, fallback=True)
    top = actions_data[0]
    reply = (f"AI Coach đang tạm bận, đây là gợi ý từ số liệu của bạn:\n\n"
             f"Nên ưu tiên **{_display_name(top)}**: " + "; ".join(top["reasons"]) + ".")
    return ChatResponse(reply=reply, tool_trace=trace, fallback=True, actions=[_link_action(top)])


@router.post("/chat", response_model=ChatResponse)
def chat(
    req: ChatRequest,
    user: dict = Depends(get_current_user),
    authorization: str = Header(None),
    db: Session = Depends(get_db),
):
    user_id = user["sub"]
    key = _cache_key(user_id, req)
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < CACHE_TTL:
        return hit[1]

    tools = Tools(authorization, req.context)
    trace: list[ToolTrace] = []
    messages: list[dict] = [{"role": "system", "content": system_prompt(req.context)}]
    messages += [m.model_dump() for m in req.messages[-10:]]

    try:
        reply = None
        for round_no in range(MAX_ROUNDS):
            last = round_no == MAX_ROUNDS - 1
            # Vòng cuối không gửi tool để model buộc phải viết câu trả lời (tool_choice="none" có khi
            # vẫn trả nội dung rỗng)
            tool_args = {} if last else {"tools": TOOLS, "tool_choice": "required" if round_no == 0 else "auto"}
            res = llm_client.chat(
                # Vòng sau ghim đúng model của vòng 1 (thought_signature không dùng chéo model được)
                model=llm_client.last_model if round_no > 0 else None,
                messages=messages,
                **tool_args,
            )
            msg = res.choices[0].message
            if not msg.tool_calls:
                reply = (msg.content or "").strip()
                break
            # Gửi lại nguyên message (kể cả trường ẩn extra_content.google.thought_signature):
            # model Gemini "thinking" từ chối vòng sau nếu thiếu chữ ký của lần gọi tool
            messages.append(msg.model_dump(exclude_none=True))
            for tc in msg.tool_calls:
                try:
                    args = json.loads(tc.function.arguments or "{}")
                except ValueError:
                    args = {}
                result = tools.run(tc.function.name, args, trace)
                messages.append({"role": "tool", "tool_call_id": tc.id, "name": tc.function.name,
                                 "content": json.dumps(result, ensure_ascii=False)})
        if not reply and tools.created:
            # Model đã tạo bài nhưng không viết lời: ghép câu trả lời từ bài vừa tạo (không phí lượt đã gọi)
            c = tools.created[-1]
            reply = f"Mình đã tạo bài luyện **{c['name']}** ({c['n']} câu) cho bạn. Bấm nút bên dưới để bắt đầu."
        if not reply:
            raise RuntimeError("LLM không trả lời sau khi gọi tool")
        actions = _practice_actions(tools, db, user_id, reply)
        # Model không tự tạo bài luyện → gắn nút luyện cho gợi ý số 1 (đã lấy ở vòng tool, không tốn lượt)
        suggested = tools.memo.get("get_next_actions{}")
        if not actions and isinstance(suggested, list) and suggested:
            actions = [_link_action(suggested[0])]
        response = ChatResponse(reply=reply, tool_trace=trace, model_used=llm_client.last_model, actions=actions)
    except Exception as e:
        logger.warning("Coach dùng fallback: %s", e)
        response = _fallback(tools, trace)
        # Bài luyện đã tạo trước khi lỗi vẫn giữ nút mở (thay cho link gợi ý chung)
        if tools.created:
            response.actions = _practice_actions(tools, db, user_id, response.reply)

    if not response.fallback:  # fallback không cache để lần sau vẫn thử LLM
        _cache[key] = (time.time(), response)
    return response


@router.post("/recommendations/{rec_id}/accept", status_code=204)
def accept_recommendation(rec_id: uuid.UUID, user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    rec = db.query(RecommendationLog).filter(
        RecommendationLog.id == rec_id, RecommendationLog.user_id == uuid.UUID(user["sub"])).first()
    if not rec:
        raise HTTPException(status_code=404, detail="Không tìm thấy gợi ý")
    rec.was_accepted = True
    db.commit()
