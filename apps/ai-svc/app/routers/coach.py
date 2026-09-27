"""
AI Coach (docs/api-contracts/coach-and-explain.md §1–2): trợ lý học TOEIC trả lời dựa trên số liệu thật
của người học, lấy bằng tool-calling tới analytics-svc (/me/*) và content-svc (tạo bài luyện).

Tool: mức thành thạo, kiểu lỗi, gợi ý học tiếp, dự đoán điểm (analytics-svc); bài làm và câu sai gần
đây (practice-svc + content-svc); mẹo / quy tắc trong kho tri thức (RAG); tạo bài luyện (content-svc).

Tiết kiệm lượt LLM và giữ chất lượng:
- tối đa 3 vòng; vòng 1 BẮT BUỘC gọi tool (được gọi nhiều tool một lúc), vòng cuối BẮT BUỘC trả lời,
  thường chỉ tốn 2 lượt / câu hỏi; kết quả tool rút gọn trước khi đưa vào prompt;
- chỉ dùng model mạnh (COACH_MODELS, không dùng bản lite); lỗi / hết lượt → câu trả lời dựng từ số liệu;
- cache 10 phút theo (người dùng, hội thoại, phiên bản số liệu): nộp bài mới là cache tự hết hạn;
  `fresh: true` (nút "Hỏi lại") bỏ qua cache.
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
# Model cho Coach: cấu hình COACH_MODELS, mặc định mọi model trừ bản lite (trả lời kém hẳn)
COACH_MODELS = [m.strip() for m in settings.coach_models.split(",") if m.strip()] or [
    m for m in llm_client._models if "lite" not in m
]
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
    # Nút "Hỏi lại": bỏ qua câu trả lời đã cache
    fresh: bool = False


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
        "name": "get_recent_attempts",
        "description": "Các bài người học đã làm gần đây: tên đề, ngày, số câu đúng / tổng, điểm quy đổi nếu là Full test.",
        "parameters": {"type": "object", "properties": {
            "limit": {"type": "integer", "description": "Số bài, mặc định 5"}}}}},
    {"type": "function", "function": {
        "name": "get_recent_mistakes",
        "description": "Các câu người học làm sai gần đây: nội dung câu, đáp án đã chọn, đáp án đúng, Part, kiểu lỗi và lý do.",
        "parameters": {"type": "object", "properties": {
            "part": {"type": "integer", "description": "Chỉ lấy câu của Part này (1-7)"},
            "limit": {"type": "integer", "description": "Số câu, mặc định 6"}}}}},
    {"type": "function", "function": {
        "name": "search_study_tips",
        "description": "Tra kho tri thức của Lexgo: chiến thuật làm từng Part, mẹo học, quy tắc ngữ pháp. Dùng khi người học hỏi cách làm / cách học / vì sao đáp án đúng.",
        "parameters": {"type": "object", "properties": {
            "query": {"type": "string", "description": "Nội dung cần tra, viết cụ thể"},
            "part": {"type": "integer", "description": "Part liên quan (1-7), nếu có"}},
            "required": ["query"]}}},
    {"type": "function", "function": {
        "name": "create_targeted_practice",
        "description": "Tạo NGAY bài luyện 10 câu cho một Part hoặc chủ đề ngữ pháp (id từ get_next_actions / get_skill_mastery). Chỉ gọi khi người học nói rõ muốn luyện bây giờ.",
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

    def data_version(self) -> str:
        """Thời điểm số liệu năng lực cập nhật lần cuối: đổi khi có bài nộp mới (dùng làm khóa cache)."""
        try:
            return str(self._get("/mastery").get("updated_at"))
        except Exception:
            return ""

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
                 "suggested_difficulty": x["suggested"]["difficulty"],
                 # Số câu thực có trong ngân hàng (analytics đã bỏ chủ đề dưới 3 câu)
                 "n_questions": x["suggested"].get("n_questions", 10)} for x in a.get("actions", [])[:3]]

    def get_score_prediction(self, **_):
        params = {"target": self.context.target_score} if self.context.target_score else None
        p = self._get("/prediction", params)
        return {k: p.get(k) for k in ("total", "listening", "reading", "confidence", "n_answers",
                                       "target_score", "gap_to_target")}

    def _attempts(self) -> list[dict]:
        r = httpx.get(f"{settings.practice_svc_url}/attempts", headers=self.headers, timeout=10)
        r.raise_for_status()
        data = r.json()
        items = data if isinstance(data, list) else data.get("data", [])
        return sorted(items, key=lambda a: a.get("submittedAt") or "", reverse=True)

    def _attempt_detail(self, attempt_id: str) -> dict:
        r = httpx.get(f"{settings.practice_svc_url}/attempts/{attempt_id}", headers=self.headers, timeout=10)
        r.raise_for_status()
        return r.json()

    def _test_title(self, test_id: str) -> str:
        try:
            r = httpx.get(f"{CONTENT_SVC_URL}/tests/{test_id}", timeout=10)
            return r.json().get("title", "") if r.status_code == 200 else ""
        except Exception:
            return ""

    def get_recent_attempts(self, limit: int = 5, **_):
        out = []
        for a in self._attempts()[: min(max(limit, 1), 8)]:
            answers = self._attempt_detail(a["id"]).get("answers", [])
            scores = a.get("scores") or {}
            out.append({
                "date": (a.get("submittedAt") or "")[:10],
                "test": self._test_title(a["testId"]),
                "mode": a.get("mode"),
                "correct": sum(1 for x in answers if x.get("isCorrect")),
                "total": len(answers),
                # Điểm quy đổi chỉ có nghĩa với Full test làm đủ
                "scaled_total": scores.get("total") if len(answers) >= 200 else None,
            })
        return out

    def get_recent_mistakes(self, part: int | None = None, limit: int = 6, **_):
        limit = min(max(limit, 1), 10)
        wrong: list[tuple[dict, dict]] = []  # (bài làm, câu trả lời sai)
        for a in self._attempts()[:5]:
            for ans in self._attempt_detail(a["id"]).get("answers", []):
                if ans.get("isCorrect") is False:
                    wrong.append((a, ans))
            if len(wrong) >= limit * 4:
                break
        if not wrong:
            return []
        ids = list(dict.fromkeys(ans["questionId"] for _, ans in wrong))[:100]
        r = httpx.get(f"{CONTENT_SVC_URL}/questions/internal/for-tagging", params={"ids": ",".join(ids)},
                      headers={"X-Internal-Secret": settings.internal_secret}, timeout=15)
        r.raise_for_status()
        qs = {q["id"]: q for q in r.json()}
        reasons: dict[str, dict] = {}
        for attempt_id in {a["id"] for a, _ in wrong}:
            try:
                report = self._get(f"/attempts/{attempt_id}/report")
                reasons.update({e["question_id"]: e for e in report.get("errors", [])})
            except Exception:
                pass
        out = []
        for a, ans in wrong:
            q = qs.get(ans["questionId"])
            if not q or (part and q.get("partCode") != f"P{part}"):
                continue
            right = next((c for c in q["choices"] if c["isCorrect"]), None)
            chosen = next((c for c in q["choices"] if c["label"] == ans.get("answerText")), None)
            err = reasons.get(ans["questionId"], {})
            out.append({
                "date": (a.get("submittedAt") or "")[:10],
                "part": q.get("partCode"),
                "question": (q.get("content") or "(câu nghe / điền đoạn văn)")[:220],
                "chosen": f"({chosen['label']}) {chosen['content'][:80]}" if chosen else ans.get("answerText"),
                "correct": f"({right['label']}) {right['content'][:80]}" if right else None,
                "error_type": err.get("error_type"),
                "reason": err.get("reason"),
            })
            if len(out) >= limit:
                break
        return out

    def search_study_tips(self, query: str, part: int | None = None, **_):
        body = {"vector": llm_client.embed(query), "limit": 3,
                "kinds": ["strategy", "tip", "grammar", "vocabulary"]}
        if part:
            body["parts"] = [part]
        r = httpx.post(f"{CONTENT_SVC_URL}/internal/knowledge-base/search", json=body,
                       headers={"X-Internal-Secret": settings.internal_secret}, timeout=15)
        r.raise_for_status()
        return [{"title": k["title"], "content": k["content"][:700]} for k in r.json()]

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
Cách làm:
- Luôn gọi tool phù hợp để lấy số liệu / kiến thức trước khi trả lời; có thể gọi nhiều tool một lúc.
  Hỏi về năng lực, điểm, lỗi → tool số liệu; hỏi về bài / câu đã làm → get_recent_attempts,
  get_recent_mistakes; hỏi cách làm, cách học, vì sao → search_study_tips (kèm số liệu nếu hữu ích).
- Chỉ dùng số liệu và kiến thức lấy từ tool; không bịa. Tool không có dữ liệu thì nói thẳng là chưa có
  và gợi ý làm bài để có dữ liệu.
Cách trả lời (tiếng Việt, Markdown đơn giản):
1. Trả lời thẳng câu hỏi ngay câu đầu.
2. Dẫn 1–3 số liệu hoặc ví dụ cụ thể (câu sai, mẹo từ kho tri thức) làm căn cứ.
3. Kết thúc bằng MỘT việc nên làm tiếp. Ngắn gọn (khoảng 80–150 từ); câu hỏi "vì sao / làm sao" được viết
   dài hơn (tối đa 250 từ).
- Chỉ gọi create_targeted_practice khi người học nói rõ muốn luyện ngay; còn lại chỉ gợi ý, nút mở bài
  luyện sẽ tự hiện dưới câu trả lời.
- Mức thành thạo và điểm dự đoán là ước lượng, không phải điểm ETS chính thức.
- Câu hỏi ngoài việc học TOEIC: từ chối lịch sự và quay lại việc học."""


_cache: dict[str, tuple[float, ChatResponse]] = {}


def _cache_key(user_id: str, req: ChatRequest, version: str) -> str:
    return (user_id + version + json.dumps([m.model_dump() for m in req.messages], ensure_ascii=False)
            + req.context.model_dump_json())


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
    n = top.get("n_questions") or 10
    href = "/practice/targeted?" + urlencode({"type": kind, "id": top["id"], "name": top["name"],
                                              "n": n, "difficulty": top["suggested_difficulty"]})
    return CoachAction(type="open_link", label=f"Luyện {n} câu {_display_name(top)}", href=href)


ERROR_VI = {"knowledge_gap": "hổng kiến thức", "slip": "sơ suất", "guess_careless": "đoán / ẩu",
            "slow_correct": "đúng nhưng chậm"}


def _fallback(tools: Tools, trace: list[ToolTrace], question: str = "") -> ChatResponse:
    """Không gọi được LLM: dựng câu trả lời từ số liệu đã lấy được (không tốn lượt). Ưu tiên số liệu của
    tool mà vòng 1 đã chọn (đúng ý câu hỏi), sau đó mới tới gợi ý học tiếp."""
    head = "AI Coach đang tạm bận, đây là số liệu của bạn:\n\n"
    # Vòng 1 lỗi trước khi kịp gọi tool → tự chọn tool theo từ khóa trong câu hỏi
    if not tools.memo:
        q = question.lower()
        if "lỗi" in q or "sai" in q:
            tools.run("get_error_profile", {"days": 30}, trace)
        elif "điểm" in q:
            tools.run("get_score_prediction", {}, trace)
    errors = next((v for k, v in tools.memo.items() if k.startswith("get_error_profile")), None)
    if isinstance(errors, dict) and errors.get("total_errors"):
        dist = sorted(errors["distribution"].items(), key=lambda x: -x[1])
        lines = [f"- **{ERROR_VI.get(t, t)}**: {round(v * 100)}%" for t, v in dist if v > 0]
        rec = errors.get("recurring") or []
        more = f"\n\nHay sai lặp lại: {', '.join(r['name'] for r in rec[:3])}." if rec else ""
        return ChatResponse(
            reply=head + f"Trong {errors['days']} ngày qua có {errors['total_errors']} câu sai hoặc chậm:\n"
            + "\n".join(lines) + more,
            tool_trace=trace, fallback=True)
    pred = tools.memo.get("get_score_prediction{}")
    if isinstance(pred, dict) and pred.get("total"):
        t = pred["total"]
        return ChatResponse(
            reply=head + f"Điểm dự đoán hiện tại khoảng **{t['point']}** ({t['low']}–{t['high']}), "
            f"ước lượng từ {pred.get('n_answers')} câu trả lời.",
            tool_trace=trace, fallback=True)
    actions_data = tools.run("get_next_actions", {}, trace)
    if not isinstance(actions_data, list) or not actions_data:
        return ChatResponse(
            reply="AI Coach đang tạm bận. Bạn hãy làm vài bài luyện để hệ thống có đủ dữ liệu gợi ý nhé.",
            tool_trace=trace, fallback=True)
    top = actions_data[0]
    reply = head + f"Nên ưu tiên **{_display_name(top)}**: " + "; ".join(top["reasons"]) + "."
    return ChatResponse(reply=reply, tool_trace=trace, fallback=True, actions=[_link_action(top)])


@router.post("/chat", response_model=ChatResponse)
def chat(
    req: ChatRequest,
    user: dict = Depends(get_current_user),
    authorization: str = Header(None),
    db: Session = Depends(get_db),
):
    user_id = user["sub"]
    tools = Tools(authorization, req.context)
    key = _cache_key(user_id, req, tools.data_version())
    hit = _cache.get(key)
    if hit and not req.fresh and time.time() - hit[0] < CACHE_TTL:
        return hit[1]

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
                only=COACH_MODELS,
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
        # Hỏi về lỗi: gắn nút luyện, chỉ chọn trong next-actions (đã lọc chủ đề đủ câu), ưu tiên
        # chủ đề đang sai lặp lại (không tốn lượt LLM)
        errors = next((v for k, v in tools.memo.items() if k.startswith("get_error_profile")), None)
        recurring = (errors or {}).get("recurring") if isinstance(errors, dict) else None
        if not actions and recurring:
            options = tools.run("get_next_actions", {}, trace)
            if isinstance(options, list) and options:
                worst = [r["name"] for r in sorted(recurring, key=lambda r: -r["wrong_in_last_10"])]
                pick = next((o for name in worst for o in options if o["name"] == name), options[0])
                actions = [_link_action(pick)]
        response = ChatResponse(reply=reply, tool_trace=trace, model_used=llm_client.last_model, actions=actions)
    except Exception as e:
        logger.warning("Coach dùng fallback: %s", e)
        response = _fallback(tools, trace, req.messages[-1].content)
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
