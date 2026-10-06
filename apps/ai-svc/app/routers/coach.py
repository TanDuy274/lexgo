"""
AI Coach (docs/api-contracts/coach-and-explain.md §1–2): trợ lý học TOEIC trả lời dựa trên số liệu thật
của người học, lấy bằng tool-calling tới analytics-svc (/me/*) và content-svc (tạo bài luyện).

Tool: lộ trình (practice-svc C8, lập lại qua path_planner); mức thành thạo, kiểu lỗi, gợi ý học tiếp,
dự đoán điểm, báo cáo từng bài (analytics-svc); bài làm và câu sai gần đây (practice-svc + content-svc);
mẹo / quy tắc trong kho tri thức (RAG); tạo bài luyện (content-svc).

Cách làm việc như một agent:
- chuỗi suy luận nhiều bước (tối đa MAX_ROUNDS - 1 vòng tool): xem kết quả bước trước rồi mới quyết định
  bước sau (vd. lộ trình → câu sai về chủ đề của nhiệm vụ → mẹo trong kho tri thức → trả lời);
- chạy dạng "run" (POST /runs + GET /runs/{id}): trang Coach thăm dò để hiện từng bước đang làm
  (gateway đệm cả response nên không stream được);
- hành động thật hiện thành thẻ (bài luyện vừa tạo, lộ trình vừa lập lại); mọi gợi ý đều ghi
  recommendation_logs (FR-20) kèm nguồn và chiều năng lực, bấm theo thì đánh dấu was_accepted;
- chủ động: bản tin hôm nay khi mở trang Coach (`brief`), hỏi về một bài vừa làm (`context.attempt_id`).

Tiết kiệm lượt LLM và giữ chất lượng:
- vòng 1 BẮT BUỘC gọi tool (được gọi nhiều tool một lúc), vòng cuối BẮT BUỘC trả lời; kết quả tool rút
  gọn trước khi đưa vào prompt;
- chỉ dùng model mạnh (COACH_MODELS, không dùng bản lite); lỗi / hết lượt → câu trả lời dựng từ số liệu;
- cache 10 phút theo (người dùng, hội thoại, phiên bản số liệu): nộp bài mới là cache tự hết hạn;
  `fresh: true` (nút "Hỏi lại") bỏ qua cache.
Tool gọi các service bằng chính bearer token của người dùng, không truyền user_id tùy ý.
"""
import asyncio
import json
import logging
import os
import re
import threading
import time
import uuid
from datetime import date, datetime
from typing import Literal, Optional
from urllib.parse import urlencode

import httpx
import redis
from openai import BadRequestError, OpenAI, RateLimitError
from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.core.config import settings
from app.core.database import SessionLocal, get_db
from app.core.llm_client import llm_client
from app.models.ai import RecommendationLog
from app.services.path_planner import build_and_save_plan, claim_manual_replan

logger = logging.getLogger(__name__)
router = APIRouter()

CONTENT_SVC_URL = os.getenv("CONTENT_SVC_URL", "http://content-svc:3002")
# 4 vòng tool + 1 vòng trả lời
MAX_ROUNDS = 5
CACHE_TTL = 600
# Bản tin chỉ đổi khi có bài nộp mới (khóa cache gồm phiên bản số liệu) → giữ cả ngày
BRIEF_TTL = 12 * 3600
RUN_TTL = 600
# Model cho Coach: cấu hình COACH_MODELS, mặc định mọi model trừ bản lite (trả lời kém hẳn)
COACH_MODELS = [m.strip() for m in settings.coach_models.split(",") if m.strip()] or [
    m for m in llm_client._models if "lite" not in m
]
# Provider dự phòng cho Coach (Groq, API tương thích OpenAI, có tool-calling): Gemini lỗi / hết lượt / treo
_fallback_key = settings.coach_fallback_api_key or settings.e2_api_key
FALLBACK_CLIENT = (OpenAI(api_key=_fallback_key, base_url=settings.coach_fallback_base_url, max_retries=0)
                   if _fallback_key else None)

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
    # Hỏi về một bài làm cụ thể (nút "Hỏi Coach về bài này" ở trang kết quả)
    attempt_id: Optional[str] = None
    # Lần mở trang Coach trước (ISO), cho bản tin "kể từ lần trước"
    last_seen: Optional[str] = None


class ChatRequest(BaseModel):
    messages: list[ChatMessage] = Field(default=[], max_length=20)
    context: CoachContext = CoachContext()
    # Nút "Hỏi lại": bỏ qua câu trả lời đã cache
    fresh: bool = False
    # Bản tin hôm nay (không cần câu hỏi)
    brief: bool = False

    @model_validator(mode="after")
    def _need_question(self):
        if not self.brief and not self.messages:
            raise ValueError("Cần ít nhất một câu hỏi")
        return self


class ToolTrace(BaseModel):
    tool: str
    args: dict
    ok: bool
    duration_ms: int
    # Kết quả tóm một dòng cho người học xem ("Nhiệm vụ: Từ loại, đang 37%")
    summary: str = ""
    running: bool = False


class CoachAction(BaseModel):
    type: Literal["open_practice", "open_link", "path_updated"]
    label: str
    href: str
    test_id: Optional[str] = None
    recommendation_id: Optional[str] = None
    # Thông tin cho thẻ: bài luyện {topic, n, difficulty, minutes}; lộ trình {note}
    meta: dict = {}


class ChatResponse(BaseModel):
    reply: str
    tool_trace: list[ToolTrace] = []
    actions: list[CoachAction] = []
    fallback: bool = False
    model_used: Optional[str] = None


class RunState(BaseModel):
    id: str
    status: Literal["running", "done"]
    steps: list[ToolTrace] = []
    result: Optional[ChatResponse] = None


# ─── Tools ───────────────────────────────────────────────────

TOOLS = [
    {"type": "function", "function": {
        "name": "get_learning_path",
        "description": "Lộ trình học hiện tại của người học: chặng đang học, NHIỆM VỤ ĐANG LÀM (chủ đề, độ khó, mục tiêu mức thành thạo, số lượt), các chặng sau, lý do lập lộ trình. Dùng đầu tiên cho câu hỏi 'hôm nay / tiếp theo nên học gì'.",
        "parameters": {"type": "object", "properties": {}}}},
    {"type": "function", "function": {
        "name": "update_learning_path",
        "description": "Lập lại lộ trình từ năng lực mới nhất (mất khoảng 20 giây, chạy nền). CHỈ gọi khi người học nói rõ muốn cập nhật / đổi / làm mới lộ trình.",
        "parameters": {"type": "object", "properties": {}}}},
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
            "topic_id": {"type": "integer", "description": "Chỉ lấy câu thuộc chủ đề ngữ pháp này (id từ lộ trình / mức thành thạo)"},
            "limit": {"type": "integer", "description": "Số câu, mặc định 6"}}}}},
    {"type": "function", "function": {
        "name": "get_attempt_report",
        "description": "Báo cáo chi tiết bài người học đang hỏi (hoặc bài gần nhất): số câu đúng, đúng/sai theo Part và chủ đề, mức thành thạo thay đổi, kiểu lỗi.",
        "parameters": {"type": "object", "properties": {}}}},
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

    def __init__(self, bearer: str, context: CoachContext, user_id: str = ""):
        self.headers = {"Authorization": bearer}
        self.user_id = user_id
        self.context = context
        self.path: dict | None = None  # lộ trình thô (C8), để dựng nút mở nhiệm vụ đang làm
        self._trace: list[ToolTrace] = []
        self.created: list[dict] = []  # bài luyện đã tạo trong lượt này
        self.replanned: dict | None = None  # kết quả update_learning_path
        self.memo: dict[str, object] = {}

    def data_version(self) -> str:
        """Số câu đã trả lời: đổi khi có bài nộp mới (dùng làm khóa cache). updated_at của /me/mastery là
        giờ gọi API nên không dùng được."""
        try:
            return str((self._get("/mastery").get("overall") or {}).get("n_answers"))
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
        # Tên tiếng Việt, sắp giảm dần: LLM dễ bỏ sót / tự dịch sai khi nhận khóa tiếng Anh không thứ tự
        dist = sorted(e["distribution"].items(), key=lambda x: -x[1])
        return {"days": e["days"], "total_errors": e["total_errors"],
                "error_types": [{"type": ERROR_VI.get(k, k), "percent": round(v * 100)} for k, v in dist if v > 0],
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
        out = {k: p.get(k) for k in ("total", "listening", "reading", "confidence", "n_answers",
                                      "target_score", "gap_to_target")}
        # Tốc độ tiến bộ thật (C9): điểm dự đoán đầu → cuối trong 90 ngày. Không đủ dữ liệu thì None, để LLM
        # không tự đặt ra một tốc độ (từng bịa "30 điểm mỗi 2 tuần")
        out["trend_90d"] = None
        try:
            pts = [x for x in self._get("/prediction/history", {"days": 90})["points"] if (x.get("total") or {}).get("point")]
            if len(pts) >= 2:
                first, last = pts[0], pts[-1]
                days = (datetime.fromisoformat(last["t"].rstrip("Z")) - datetime.fromisoformat(first["t"].rstrip("Z"))).days
                if days >= 7:
                    delta = last["total"]["point"] - first["total"]["point"]
                    out["trend_90d"] = {"from_date": first["t"][:10], "from": first["total"]["point"],
                                        "to": last["total"]["point"], "days": days,
                                        "points_per_week": round(delta / days * 7, 1)}
        except Exception as e:
            logger.info("Không lấy được lịch sử dự đoán: %s", e)
        return out

    def _current_path(self) -> dict | None:
        """C8. Endpoint đọc người dùng từ header x-user-id (gateway gắn) nên gọi thẳng phải tự gắn."""
        r = httpx.get(f"{settings.practice_svc_url}/learning-paths/current",
                      headers={**self.headers, "x-user-id": self.user_id}, timeout=10)
        r.raise_for_status()
        self.path = r.json() if r.text.strip() else None
        return self.path

    def get_learning_path(self, **_):
        p = self._current_path()
        if not p:
            return {"has_path": False, "note": "Người học chưa có lộ trình (chưa đặt mục tiêu điểm)."}
        stage = next((m for m in p["modules"] if m["status"] == "in_progress"), None)
        task = _current_task(p)
        now = None
        if task and task.get("dimensionId") is not None:
            # Mức hiện tại của nhiệm vụ lấy từ /me/mastery (C8 không có)
            # (gọi thẳng, không qua run: bước phụ, không hiện thành một bước riêng trên trang Coach)
            mastery = self.memo.get("get_skill_mastery{}")
            if mastery is None:
                mastery = self.memo["get_skill_mastery{}"] = self.get_skill_mastery()
            if isinstance(mastery, dict):
                key = "parts" if task.get("dimensionType") == "part" else "grammar_topics"
                now = next((d["mastery_pct"] for d in mastery.get(key, []) if d["id"] == task["dimensionId"]), None)
        summary = _task_summary(task, now) if task else None
        hint = None
        if summary and summary["type"] == "targeted_practice":
            arg = f"part={summary['part']}" if "part" in summary else f"topic_id={summary['topic_id']}"
            hint = (f"Muốn biết vì sao người học còn yếu ở nhiệm vụ này: get_recent_mistakes({arg}), "
                    "rồi search_study_tips đúng lỗi thấy được.")
        completed = p.get("status") == "completed"
        return {
            "has_path": True,
            "status": p.get("status"),
            **({"note": "Người học đã hoàn thành lộ trình này (mọi chặng xong). Gợi ý lập lộ trình tiếp theo "
                        "(update_learning_path nếu người học đồng ý) hoặc nâng mục tiêu điểm."} if completed else {}),
            "next_step_hint": hint,
            "updated_reason": p.get("planReason"),
            "target_score": p.get("targetScore"),
            "stages": [{"title": m["title"], "status": m["status"],
                        "done": sum(t["status"] == "completed" for t in m["tasks"]), "total": len(m["tasks"])}
                       for m in p["modules"]],
            "current_stage": stage["title"] if stage else None,
            "current_task": summary,
        }

    def update_learning_path(self, **_):
        p = self.path if self.path is not None else self._current_path()
        if not p:
            return {"started": False, "note": "Chưa có lộ trình. Người học cần đặt mục tiêu điểm ở trang Mục tiêu trước."}
        if not claim_manual_replan(self.user_id):
            self.replanned = {"started": False, "note": "Lộ trình vừa được cập nhật trong 1 phút qua, chưa lập lại."}
            return self.replanned
        goal = {"target_score": p.get("targetScore"), "target_date": p.get("targetDate"),
                "daily_minutes": p.get("dailyMinutes")}
        # Luồng riêng (không dùng BackgroundTasks): Coach có thể đang chạy trong luồng của một run
        threading.Thread(target=lambda: asyncio.run(build_and_save_plan(self.user_id, p["goalId"], goal, "manual")),
                         daemon=True).start()
        self.replanned = {"started": True, "note": "Đang lập lại lộ trình từ năng lực mới nhất, khoảng 20 giây sẽ xong."}
        return self.replanned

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

    def _report(self, attempt_id: str) -> dict:
        key = "_report" + attempt_id
        if key not in self.memo:
            self.memo[key] = self._get(f"/attempts/{attempt_id}/report")
        return self.memo[key]

    def get_attempt_report(self, **_):
        # Không nhận id từ LLM (model hay truyền null / id bịa): bài đang hỏi, không có thì bài gần nhất
        attempt_id = self.context.attempt_id
        attempt = None
        if not attempt_id:
            items = self._attempts()
            if not items:
                return {"note": "Người học chưa làm bài nào."}
            attempt = items[0]
            attempt_id = attempt["id"]
        rep_ = self._report(attempt_id)
        if rep_.get("status") != "ready":
            return {"note": "Bài này đang được chấm, thử lại sau vài giây."}
        test_id = (attempt or self._attempt_detail(attempt_id)).get("testId")
        # Yếu nhất = sai nhiều câu nhất (tỉ lệ trên 2–3 câu dễ gây hiểu nhầm), hòa thì tỉ lệ đúng thấp hơn
        topics = sorted((t for t in rep_["by_grammar_topic"] if t["total"] - t["correct"] > 0),
                        key=lambda t: (-(t["total"] - t["correct"]), t["correct"] / t["total"]))
        dist = sorted(rep_["error_distribution"].items(), key=lambda x: -x[1])
        return {
            "test": self._test_title(test_id) if test_id else "",
            "date": (rep_.get("submitted_at") or "")[:10],
            "correct": rep_["summary"]["correct"], "total": rep_["summary"]["total"],
            "by_part": [{"part": f"Part {p['dimension_id']} · {PART_NAMES.get(p['dimension_id'], '')}",
                         "correct": p["correct"], "wrong": p["total"] - p["correct"], "total": p["total"]}
                        for p in rep_["by_part"]],
            # Chủ đề ngữ pháp tính trên cả bài (không gắn với Part nào)
            "weakest_topics": [{"id": t["dimension_id"], "name": t["name"], "correct": t["correct"],
                                "wrong": t["total"] - t["correct"], "total": t["total"]} for t in topics[:3]],
            "mastery_changes": [{"name": m["name"], "before": round(m["before_pct"]), "after": round(m["after_pct"])}
                                for m in rep_["mastery_changes"][:4]],
            "error_types": [{"type": ERROR_VI.get(k, k), "count": v} for k, v in dist if v > 0],
            "recurring": [r["name"] for r in rep_.get("recurring", [])][:3],
        }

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
            # Bản tin: đánh dấu sẵn bài mới từ lần mở Coach trước (LLM hay so sánh ngày sai)
            if self.context.last_seen:
                out[-1]["new_since_last_visit"] = (a.get("submittedAt") or "") > self.context.last_seen
        return out

    def get_recent_mistakes(self, part: int | None = None, topic_id: int | None = None, limit: int = 5, **_):
        limit = min(max(limit, 1), 10)
        wrong: list[tuple[dict, dict]] = []  # (bài làm, câu trả lời sai)
        # Lọc theo Part / chủ đề thì duyệt nhiều bài hơn mới đủ câu
        n_attempts = 5 if not (part or topic_id) else 10
        for a in self._attempts()[:n_attempts]:
            for ans in self._attempt_detail(a["id"]).get("answers", []):
                if ans.get("isCorrect") is False:
                    wrong.append((a, ans))
            if len(wrong) >= limit * (4 if not (part or topic_id) else 12):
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
                reasons.update({e["question_id"]: e for e in self._report(attempt_id).get("errors", [])})
            except Exception:
                pass
        out = []
        for a, ans in wrong:
            q = qs.get(ans["questionId"])
            if not q or (part and q.get("partCode") != f"P{part}"):
                continue
            if topic_id and topic_id not in reasons.get(ans["questionId"], {}).get("grammar_topic_ids", []):
                continue
            right = next((c for c in q["choices"] if c["isCorrect"]), None)
            chosen = next((c for c in q["choices"] if c["label"] == ans.get("answerText")), None)
            err = reasons.get(ans["questionId"], {})
            out.append({
                "date": (a.get("submittedAt") or "")[:10],
                "part": q.get("partCode"),
                "question": (q.get("content") or "(câu nghe / điền đoạn văn)")[:160],
                "chosen": f"({chosen['label']}) {chosen['content'][:60]}" if chosen else ans.get("answerText"),
                "correct": f"({right['label']}) {right['content'][:60]}" if right else None,
                "error_type": ERROR_VI.get(err.get("error_type"), err.get("error_type")),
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
        self.created.append({"test_id": test_id, "name": topic_name, "difficulty": difficulty, "n": body["limit"],
                             "topic_type": topic_type, "topic_id": topic_id})
        return {"test_id": test_id, "created": True}

    def run(self, name: str, args: dict, trace: list[ToolTrace]):
        self._trace = trace
        # Gọi lại cùng tham số trong một lượt (fallback, chạy lại bằng provider dự phòng) → dùng kết quả cũ,
        # kể cả tool có tác dụng phụ (không tạo trùng bài luyện, không lập lại lộ trình hai lần)
        memo_key = name + json.dumps(args, sort_keys=True)
        if memo_key in self.memo:
            return self.memo[memo_key]
        # Thêm bước vào trace ngay khi bắt đầu để trang Coach hiện "đang làm"
        step = ToolTrace(tool=name, args=args, ok=False, duration_ms=0, running=True)
        trace.append(step)
        t0 = time.monotonic()
        try:
            if name not in {t["function"]["name"] for t in TOOLS}:
                raise ValueError(f"tool lạ: {name}")
            result, ok = getattr(self, name)(**args), True
        except Exception as e:  # tool lỗi → báo cho LLM biết, không làm hỏng cả lượt
            logger.warning("Coach tool %s lỗi: %s", name, e)
            result, ok = {"error": "Không lấy được dữ liệu"}, False
        step.ok, step.duration_ms = ok, int((time.monotonic() - t0) * 1000)
        step.summary = _summarize(name, args, result) if ok else "không lấy được dữ liệu"
        step.running = False
        if isinstance(trace, _RunSteps):
            trace.flush()  # bước vừa xong → trang Coach thấy ngay
        if ok:
            self.memo[memo_key] = result
        return result


def _summarize(name: str, args: dict, r) -> str:
    """Kết quả tool tóm một dòng cho người học (không tốn lượt LLM)."""
    try:
        if name == "get_learning_path":
            if not r.get("has_path"):
                return "chưa có lộ trình"
            if r.get("status") == "completed":
                return "đã hoàn thành lộ trình"
            t = r.get("current_task") or {}
            if t.get("type") == "targeted_practice":
                now = f", đang {t['mastery_now']}%" if t.get("mastery_now") is not None else ""
                return f"nhiệm vụ: {t['topic']}{now}"
            return f"chặng {r.get('current_stage') or ''}".strip()
        if name == "update_learning_path":
            return "đang lập lại lộ trình" if r.get("started") else "chưa lập lại (vừa cập nhật)"
        if name == "get_skill_mastery":
            parts = sorted(r.get("parts") or [], key=lambda d: d["mastery_pct"])
            overall = (r.get("overall") or {}).get("mastery_pct")
            head = f"tổng {round(overall)}%" if overall is not None else "chưa có số liệu"
            return head + (f", thấp nhất {parts[0]['name']} {parts[0]['mastery_pct']}%" if parts else "")
        if name == "get_error_profile":
            if not r.get("total_errors"):
                return "chưa có câu sai"
            top = r["error_types"][0]
            return f"{r['total_errors']} câu sai / chậm, nhiều nhất {top['type']} {top['percent']}%"
        if name == "get_next_actions":
            return f"ưu tiên: {_display_name(r[0])}" if r else "chưa có gợi ý"
        if name == "get_score_prediction":
            t = r.get("total") or {}
            return f"khoảng {t['point']} điểm ({t['low']}–{t['high']})" if t.get("point") else "chưa đủ dữ liệu"
        if name == "get_recent_attempts":
            if not r:
                return "chưa làm bài nào"
            a = r[0]
            return f"{len(r)} bài, gần nhất {a['test'] or 'bài luyện'} {a['correct']}/{a['total']}"
        if name == "get_recent_mistakes":
            scope = f" Part {args['part']}" if args.get("part") else (" của chủ đề" if args.get("topic_id") else "")
            return f"{len(r)} câu sai{scope}" if r else f"không có câu sai{scope}"
        if name == "get_attempt_report":
            if "correct" not in r:
                return r.get("note", "")
            weak = f", yếu nhất {r['weakest_topics'][0]['name']}" if r.get("weakest_topics") else ""
            return f"{r['correct']}/{r['total']} câu đúng{weak}"
        if name == "search_study_tips":
            return f"{len(r)} mục" + (f": {r[0]['title']}" if r else "")
        if name == "create_targeted_practice":
            return f"đã tạo bài {args.get('n') or 10} câu {args.get('topic_name', '')}".strip()
    except Exception:
        pass
    return ""


# ─── Hội thoại ───────────────────────────────────────────────

def system_prompt(ctx: CoachContext, brief: bool = False) -> str:
    goal = ""
    if ctx.target_score:
        goal = f"Mục tiêu của người học: {ctx.target_score} điểm"
        goal += f", thi ngày {ctx.target_date}." if ctx.target_date else "."
    about = ""
    if ctx.attempt_id:
        about = ("Người học đang hỏi về MỘT bài vừa làm: gọi get_attempt_report (không cần attempt_id) trước, "
                 "rồi đào sâu vào chủ đề / Part yếu nhất của bài đó.")
    return f"""Bạn là AI Coach của Lexgo, huấn luyện viên luyện thi TOEIC Listening & Reading. Hôm nay là {date.today().isoformat()}.
{goal}
{about}
Cách làm việc (như một huấn luyện viên, từng bước):
- Luôn gọi tool để lấy số liệu / kiến thức trước khi trả lời. Sau mỗi bước, đọc kết quả rồi quyết định
  bước tiếp theo để hiểu VÌ SAO, không dừng ở con số bề mặt. Tối đa 4 bước; không gọi lại tool đã có kết quả.
  Ví dụ "hôm nay nên học gì": get_learning_path → get_recent_mistakes(topic_id / part của nhiệm vụ đang
  làm) để xem người học sai kiểu gì → search_study_tips đúng lỗi đó → trả lời.
  Ví dụ "hay mắc lỗi gì": get_error_profile → get_recent_mistakes để lấy ví dụ thật → trả lời.
- Việc nên làm là nhiệm vụ đang làm của lộ trình (get_learning_path); chỉ dùng get_next_actions khi chưa
  có lộ trình. Hỏi về điểm → get_score_prediction; về bài đã làm → get_recent_attempts / get_attempt_report;
  cách làm, cách học, vì sao → search_study_tips (kèm số liệu nếu hữu ích).
- Chỉ dùng số liệu và kiến thức lấy từ tool; không bịa. Tool không có dữ liệu thì nói thẳng là chưa có
  và gợi ý làm bài để có dữ liệu.
Cách trả lời (tiếng Việt, Markdown đơn giản):
1. Trả lời thẳng câu hỏi ngay câu đầu.
2. Dẫn 1–3 số liệu hoặc ví dụ cụ thể (câu sai, mẹo từ kho tri thức) làm căn cứ.
3. Kết thúc bằng MỘT việc nên làm tiếp. Ngắn gọn: TỐI ĐA 150 từ; câu hỏi "vì sao / làm sao" tối đa 220 từ.
   Chỉ dùng đoạn văn ngắn và gạch đầu dòng: KHÔNG dùng bảng, không dùng tiêu đề (#).
- Chỉ gọi create_targeted_practice khi người học nói rõ muốn luyện ngay một chủ đề cụ thể; chỉ gọi
  update_learning_path khi người học nói rõ muốn cập nhật lộ trình.
- Thẻ bài luyện / lộ trình tự hiện dưới câu trả lời: không nhắc hay mô tả nút bấm, không hỏi lại
  "bạn có muốn tạo bài không".
- Mức thành thạo và điểm dự đoán là ước lượng, không phải điểm ETS chính thức. Không tự quy đổi số câu đúng
  của một bài ra điểm TOEIC (điểm chỉ lấy từ get_score_prediction hoặc scaled_total).
- Không nêu tên tool, id nội bộ (topic_id, test_id…) hay tên trường dữ liệu.
- Mục tiêu điểm, ngày thi, thời gian cần ôn, kế hoạch học đều THUỘC phạm vi: dùng get_score_prediction
  (khoảng cách tới mục tiêu, trend_90d = tốc độ tiến bộ thật) + get_learning_path để trả lời. Tốc độ tiến bộ
  CHỈ lấy từ trend_90d; trend_90d là null hoặc không tăng thì nói chưa đủ dữ liệu để ước lượng thời gian,
  không tự đặt ra tốc độ, và gợi ý làm thêm bài (Full Test) để ước lượng được. Có trend_90d thì nói rõ đây
  là ngoại suy theo tốc độ hiện tại, càng lên điểm cao thường tiến bộ chậm hơn.
- Chỉ câu hỏi không liên quan tới việc học tiếng Anh / TOEIC mới từ chối lịch sự và quay lại việc học."""


BRIEF_PROMPT = """Viết BẢN TIN HÔM NAY cho người học (họ vừa mở bản tin, chưa hỏi gì).
Gọi cùng lúc get_learning_path và get_score_prediction; nếu nhiệm vụ đang làm có chủ đề thì có thể xem thêm
get_recent_mistakes của chủ đề đó.
Viết đúng 3 gạch đầu dòng, tổng dưới 90 từ, không chào hỏi, không nêu tên trường dữ liệu hay từ tiếng Anh:
- **Kể từ lần trước**: {since}
- **Hôm nay**: nhiệm vụ đang làm của lộ trình và vì sao (1 số liệu).
- **Lưu ý**: một điểm cụ thể (câu sai lặp lại, điểm dự đoán so với mục tiêu…)."""


def _since_text(tools: "Tools", trace: list[ToolTrace]) -> str:
    """Câu "kể từ lần trước" tính sẵn bằng code (LLM hay so ngày sai và nhắc cả tên trường dữ liệu)."""
    attempts = tools.run("get_recent_attempts", {"limit": 3}, trace)
    if not isinstance(attempts, list):
        return "chưa lấy được các bài đã làm."
    if not attempts:
        return "bạn chưa làm bài nào."
    fmt = lambda a: f"{a['test'] or 'bài luyện'} ({a['correct']}/{a['total']} câu, ngày {a['date']})"  # noqa: E731
    new = [a for a in attempts if a.get("new_since_last_visit")] if tools.context.last_seen else attempts
    if new:
        return f"bạn đã làm {len(new)} bài: " + "; ".join(fmt(a) for a in new) + "."
    return f"chưa có bài mới; bài gần nhất là {fmt(attempts[0])}."


_cache: dict[str, tuple[float, ChatResponse]] = {}


def _gemini_call(round_no: int, messages: list[dict], tool_args: dict):
    return llm_client.chat(
        # Vòng sau ghim đúng model của vòng 1 (thought_signature không dùng chéo model được)
        model=llm_client.last_model if round_no > 0 else None,
        only=COACH_MODELS,
        budget=settings.coach_llm_budget,
        timeout=settings.coach_llm_timeout,
        fallback=False,  # Coach tự chạy lại cả lượt bằng provider dự phòng (_answer)
        messages=messages,
        **tool_args,
    ), (llm_client.last_model if round_no > 0 else None)


def _fallback_call(round_no: int, messages: list[dict], tool_args: dict):
    for attempt in range(3):
        try:
            res = FALLBACK_CLIENT.chat.completions.create(
                model=settings.coach_fallback_model, messages=messages, timeout=settings.coach_llm_timeout, **tool_args)
            return res, settings.coach_fallback_model
        except BadRequestError as e:
            # Groq trả 400 "tool_use_failed" khi tool_choice="required" mà model trả lời bằng chữ (vd. câu hỏi
            # nó cho là không cần số liệu) → gọi lại vòng đó, để model tự chọn gọi tool hay trả lời
            if "tool_use_failed" not in str(e) or tool_args.get("tool_choice") != "required":
                raise
            tool_args = {**tool_args, "tool_choice": "auto"}
        except RateLimitError as e:
            # Groq free giới hạn token / phút; chuỗi nhiều bước hay chạm ngưỡng, thường chỉ phải chờ vài giây
            m = re.search(r"try again in ([\d.]+)(ms|s)", str(e))
            wait = (float(m.group(1)) / (1000 if m.group(2) == "ms" else 1) + 1) if m else None
            if attempt == 2 or wait is None or wait > 30:
                raise
            time.sleep(wait)


# Gemini lỗi hết các model (hết lượt ngày / quá tải) → bỏ qua Gemini một lúc, đi thẳng provider dự phòng
# (khỏi mất 30–40 giây thử lại từng model ở mỗi câu hỏi)
GEMINI_COOLDOWN = 300
_gemini_down_until = 0.0


def _agent_loop(call, base_messages: list[dict], tools: "Tools", trace: list[ToolTrace]) -> tuple[str | None, str | None]:
    """Tối đa MAX_ROUNDS vòng; vòng 1 bắt buộc gọi tool, vòng cuối bắt buộc trả lời. Trả (câu trả lời, model)."""
    messages = list(base_messages)
    model = None
    for round_no in range(MAX_ROUNDS):
        last = round_no == MAX_ROUNDS - 1
        # Vòng cuối không gửi tool để model buộc phải viết câu trả lời (tool_choice="none" có khi
        # vẫn trả nội dung rỗng)
        tool_args = {} if last else {"tools": TOOLS, "tool_choice": "required" if round_no == 0 else "auto"}
        res, _ = call(round_no, messages, tool_args)
        model = getattr(res, "model", None) or model
        msg = res.choices[0].message
        if not msg.tool_calls:
            return (msg.content or "").strip() or None, model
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
    return None, model


def _cache_key(user_id: str, req: ChatRequest, version: str) -> str:
    ctx = req.context.model_dump(exclude={"last_seen"}) if req.brief else req.context.model_dump()
    return (user_id + version + ("brief" + date.today().isoformat() if req.brief else "")
            + json.dumps([m.model_dump() for m in req.messages], ensure_ascii=False) + json.dumps(ctx))


def _log_recommendation(db: Session, user_id: str, action: CoachAction, reason: str, source: str,
                        dim: tuple[str | None, int | None] = (None, None)) -> CoachAction:
    """FR-20: ghi mọi gợi ý Coach đưa ra (nguồn + chiều năng lực); bấm theo → /recommendations/{id}/accept."""
    rec = RecommendationLog(user_id=uuid.UUID(user_id),
                            recommended_test_id=uuid.UUID(action.test_id) if action.test_id else None,
                            reason=reason[:1000], source=source, dimension_type=dim[0], dimension_id=dim[1])
    db.add(rec)
    db.commit()
    action.recommendation_id = str(rec.id)
    # Link mở bài làm mang theo mã gợi ý: trang làm bài gửi kèm khi nộp → practice-svc báo "làm xong" (FR-20 tầng 2)
    if action.href.startswith(("/exam/", "/practice/targeted")):
        action.href += ("&" if "?" in action.href else "?") + urlencode({"rec": action.recommendation_id})
    return action


def _minutes(n: int, listening: bool) -> int:
    # Ước lượng thời gian làm: nghe ~50 giây / câu, đọc ~35 giây / câu
    return max(3, round(n * (50 if listening else 35) / 60))


def _practice_actions(tools: Tools, db: Session, user_id: str, reply: str) -> list[CoachAction]:
    actions = []
    for c in tools.created:
        label = f"Luyện {c['n']} câu {c['name']}" + (f" · {DIFFICULTY_VI[c['difficulty']]}" if c.get("difficulty") else "")
        dim_type = "part" if c["topic_type"] == "part" else "grammar_topic"
        action = CoachAction(
            type="open_practice", label=label, test_id=c["test_id"],
            href=f"/exam/{c['test_id']}?mode=practice&scope=targeted",
            meta={"topic": c["name"], "n": c["n"], "difficulty": DIFFICULTY_VI.get(c.get("difficulty") or ""),
                  "minutes": _minutes(c["n"], dim_type == "part" and c["topic_id"] <= 4)})
        actions.append(_log_recommendation(db, user_id, action, reply, "coach_created", (dim_type, c["topic_id"])))
    return actions


def _current_task(path: dict | None) -> dict | None:
    """Nhiệm vụ đang làm = task đầu tiên chưa xong của chặng đang học (giống Tổng quan / Lộ trình)."""
    stage = next((m for m in (path or {}).get("modules", []) if m["status"] == "in_progress"), None)
    return next((t for t in (stage or {}).get("tasks", []) if t["status"] != "completed"), None)


# Loại chiều năng lực → topicType của trang /practice/targeted (content-svc generate-targeted)
TARGET_TYPE = {"part": "part", "grammar_topic": "grammar", "listening_format": "format"}


def _is_listening(dim_type: str | None, dim_id: int | None) -> bool:
    """Chiều thuộc phần Nghe: Part 1–4, hoặc dạng câu Nghe (Part 3 + 4)."""
    return dim_type == "listening_format" or (dim_type == "part" and (dim_id or 0) <= 4)


def _task_name(t: dict) -> str:
    if t.get("dimensionType") == "part" and t.get("dimensionId") is not None:
        return f"Part {t['dimensionId']} · {PART_NAMES.get(t['dimensionId'], '')}"
    return t.get("dimensionName") or ""


def _task_summary(t: dict, now: float | None) -> dict:
    if t["taskType"] == "targeted_practice":
        # id để bước sau đào sâu đúng chủ đề (get_recent_mistakes / create_targeted_practice)
        dim = {"part": t["dimensionId"]} if t.get("dimensionType") == "part" else {"topic_id": t.get("dimensionId")}
        return {"type": "targeted_practice", "topic": _task_name(t), **dim,
                "difficulty": DIFFICULTY_VI.get(t.get("difficulty") or "", t.get("difficulty")),
                "n_questions": t.get("nQuestions"),
                "mastery_now": round(now) if now is not None else None,
                "mastery_target": round(t["targetMasteryPct"]) if t.get("targetMasteryPct") is not None else None,
                "attempts": f"{t.get('attemptsCount') or 0}/3"}
    return {"type": t["taskType"], "minutes": t.get("estimatedDurationMinutes")}


def _path_action(path: dict | None) -> CoachAction | None:
    """Nút mở nhiệm vụ đang làm của lộ trình (cùng đích với Tổng quan / Lộ trình)."""
    t = _current_task(path)
    if not t:
        return None
    if t["taskType"] == "targeted_practice" and t.get("dimensionId") is not None:
        n = t.get("nQuestions") or 10
        q = {"type": TARGET_TYPE.get(t.get("dimensionType"), "part"), "id": t["dimensionId"],
             "name": t.get("dimensionName") or "", "n": n}
        if t.get("difficulty"):
            q["difficulty"] = t["difficulty"]
        listening = _is_listening(t.get("dimensionType"), t["dimensionId"])
        return CoachAction(type="open_link", label=f"Luyện {n} câu {_task_name(t)}",
                           href="/practice/targeted?" + urlencode(q),
                           meta={"topic": _task_name(t), "n": n, "difficulty": DIFFICULTY_VI.get(t.get("difficulty") or ""),
                                 "minutes": _minutes(n, listening), "from_path": True})
    if t["taskType"] == "dictation" and t.get("referenceId") and t.get("dimensionId"):
        left = max(0, (t.get("nQuestions") or 0) - int(t.get("scoreAchieved") or 0))
        return CoachAction(type="open_link", label=f"Nghe chép {left or ''} câu {_task_name(t)}".replace("  ", " "),
                           href=f"/practice/dictation/{t['referenceId']}?part={t['dimensionId']}",
                           meta={"topic": _task_name(t), "n": left, "minutes": t.get("estimatedDurationMinutes"),
                                 "from_path": True})
    if t["taskType"] in ("mini_test", "full_test") and t.get("referenceId"):
        label = "Làm bài Mini Test" if t["taskType"] == "mini_test" else "Làm bài Full Test"
        return CoachAction(type="open_link", label=label, href=f"/exam/{t['referenceId']}")
    return CoachAction(type="open_link", label="Mở lộ trình", href="/journey")


def _display_name(top: dict) -> str:
    if top["dimension_type"] == "part":
        return f"Part {top['id']} · {PART_NAMES.get(top['id'], '')}"
    return top["name"]


def _link_action(top: dict) -> CoachAction:
    """Nút mở trang luyện theo chủ đề (trang này tự tạo bài) cho một gợi ý của next-actions."""
    kind = TARGET_TYPE.get(top["dimension_type"], "grammar")
    n = top.get("n_questions") or 10
    href = "/practice/targeted?" + urlencode({"type": kind, "id": top["id"], "name": top["name"],
                                              "n": n, "difficulty": top["suggested_difficulty"]})
    return CoachAction(type="open_link", label=f"Luyện {n} câu {_display_name(top)}", href=href,
                       meta={"topic": _display_name(top), "n": n,
                             "difficulty": DIFFICULTY_VI.get(top["suggested_difficulty"] or ""),
                             "minutes": _minutes(n, _is_listening(top["dimension_type"], top["id"]))})


def _log_link(db: Session, user_id: str, action: CoachAction | None, reply: str, source: str,
              dim: tuple[str | None, int | None]) -> list[CoachAction]:
    return [_log_recommendation(db, user_id, action, reply, source, dim)] if action else []


def _path_dim(path: dict | None) -> tuple[str | None, int | None]:
    t = _current_task(path) or {}
    return t.get("dimensionType"), t.get("dimensionId")


ERROR_VI = {"knowledge_gap": "hổng kiến thức", "slip": "sơ suất", "guess_careless": "đoán / ẩu",
            "slow_correct": "đúng nhưng chậm"}


_TOOL_NAMES = "|".join(t["function"]["name"] for t in TOOLS)
# "(`get_attempt_report`)", "(create_targeted_practice nếu muốn ngay)" → bỏ cả cặp ngoặc; tên trơn → bỏ tên
_TOOL_PAREN = re.compile(rf"\s*\([^()]*\b(?:{_TOOL_NAMES})\b[^()]*\)")
_TOOL_BARE = re.compile(rf"\s*`?\b(?:{_TOOL_NAMES})\b`?(?:\(\))?")


def _strip_tool_names(reply: str) -> str:
    """Model (nhất là provider dự phòng) đôi khi vẫn nhắc tên tool dù prompt đã cấm: bỏ khỏi câu trả lời."""
    return _TOOL_BARE.sub("", _TOOL_PAREN.sub("", reply))


def _fallback_brief(tools: Tools, trace: list[ToolTrace], db: Session, user_id: str) -> ChatResponse:
    """Bản tin khi không gọi được LLM: dựng 3 dòng từ số liệu (không tốn lượt)."""
    def got(name: str, args: dict):
        key = next((k for k in tools.memo if k.startswith(name)), None)
        return tools.memo[key] if key else tools.run(name, args, trace)

    path = got("get_learning_path", {})
    pred = got("get_score_prediction", {})
    lines = ["- **Kể từ lần trước**: " + _since_text(tools, trace)]
    task = path.get("current_task") if isinstance(path, dict) else None
    if task and task.get("type") == "targeted_practice":
        what = f"luyện **{task['topic']}**"
        if task.get("mastery_now") is not None and task.get("mastery_target") is not None:
            what += f" (đang {task['mastery_now']}%, mục tiêu {task['mastery_target']}%)"
        lines.append(f"- **Hôm nay**: {what}.")
    elif task:
        lines.append(f"- **Hôm nay**: làm bài kiểm tra của chặng **{path.get('current_stage')}**.")
    elif isinstance(path, dict) and not path.get("has_path"):
        lines.append("- **Hôm nay**: đặt mục tiêu điểm để Lexgo lập lộ trình cho bạn.")
    elif isinstance(path, dict) and path.get("status") == "completed":
        lines.append("- **Hôm nay**: bạn đã hoàn thành lộ trình, mở Lộ trình học để lập lộ trình tiếp theo.")
    total = pred.get("total") if isinstance(pred, dict) else None
    if total and total.get("point"):
        gap = pred.get("gap_to_target")
        more = f", còn cách mục tiêu {gap} điểm" if gap and gap > 0 else ""
        lines.append(f"- **Điểm dự đoán**: khoảng **{total['point']}** ({total['low']}–{total['high']}){more}.")
    reply = "\n".join(lines)
    actions = _log_link(db, user_id, _path_action(tools.path), reply, "path_task", _path_dim(tools.path)) if task else []
    return ChatResponse(reply=reply, tool_trace=trace, fallback=True, actions=actions)


def _fallback(tools: Tools, trace: list[ToolTrace], question: str, db: Session, user_id: str) -> ChatResponse:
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
    report = tools.memo.get("get_attempt_report{}")
    if isinstance(report, dict) and "correct" in report:
        weak = report.get("weakest_topics") or []
        more = ("\n\nChủ đề yếu nhất trong bài: "
                + ", ".join(f"{t['name']} ({t['correct']}/{t['total']})" for t in weak) + ".") if weak else ""
        return ChatResponse(
            reply=head + f"Bài **{report['test'] or 'vừa làm'}**: đúng {report['correct']}/{report['total']} câu." + more,
            tool_trace=trace, fallback=True)
    errors = next((v for k, v in tools.memo.items() if k.startswith("get_error_profile")), None)
    if isinstance(errors, dict) and errors.get("total_errors"):
        lines = [f"- **{x['type']}**: {x['percent']}%" for x in errors["error_types"]]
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
    path = tools.memo.get("get_learning_path{}") or tools.run("get_learning_path", {}, trace)
    task = path.get("current_task") if isinstance(path, dict) else None
    if task and tools.path:
        if task["type"] == "targeted_practice":
            what = f"luyện **{task['topic']}**"
            if task.get("mastery_now") is not None and task.get("mastery_target") is not None:
                what += f" (đang {round(task['mastery_now'])}%, mục tiêu {round(task['mastery_target'])}%)"
        else:
            what = "làm bài kiểm tra của chặng"
        reply = head + f"Nhiệm vụ đang làm trong lộ trình (chặng **{path['current_stage']}**): {what}."
        return ChatResponse(reply=reply, tool_trace=trace, fallback=True,
                            actions=_log_link(db, user_id, _path_action(tools.path), reply, "path_task",
                                              _path_dim(tools.path)))
    actions_data = tools.run("get_next_actions", {}, trace)
    if not isinstance(actions_data, list) or not actions_data:
        return ChatResponse(
            reply="AI Coach đang tạm bận. Bạn hãy làm vài bài luyện để hệ thống có đủ dữ liệu gợi ý nhé.",
            tool_trace=trace, fallback=True)
    top = actions_data[0]
    reply = head + f"Nên ưu tiên **{_display_name(top)}**: " + "; ".join(top["reasons"]) + "."
    return ChatResponse(reply=reply, tool_trace=trace, fallback=True,
                        actions=_log_link(db, user_id, _link_action(top), reply, "next_action",
                                          (top["dimension_type"], top["id"])))


def _answer(req: ChatRequest, user_id: str, authorization: str, db: Session,
            trace: list[ToolTrace] | None = None) -> ChatResponse:
    """Một lượt Coach. `trace` do nơi gọi truyền vào để thấy từng bước khi đang chạy (run)."""
    tools = Tools(authorization, req.context, user_id)
    key = _cache_key(user_id, req, tools.data_version())
    hit = _cache.get(key)
    if hit and not req.fresh and time.time() - hit[0] < (BRIEF_TTL if req.brief else CACHE_TTL):
        if trace is not None:
            trace.extend(hit[1].tool_trace)
        return hit[1]

    trace = trace if trace is not None else []
    messages: list[dict] = [{"role": "system", "content": system_prompt(req.context, req.brief)}]
    if req.brief:
        since = _since_text(tools, trace)
        messages.append({"role": "user", "content": BRIEF_PROMPT.format(
            since=f"viết lại đúng ý câu sau: \"{since}\"")})
    else:
        messages += [m.model_dump() for m in req.messages[-6:]]
    question = "bản tin hôm nay" if req.brief else req.messages[-1].content

    global _gemini_down_until
    try:
        try:
            if FALLBACK_CLIENT is not None and settings.llm_primary == "fallback":
                raise RuntimeError("LLM_PRIMARY=fallback, dùng provider dự phòng")
            if FALLBACK_CLIENT is not None and time.time() < _gemini_down_until:
                raise RuntimeError("Gemini vừa lỗi, tạm bỏ qua")
            reply, model_used = _agent_loop(_gemini_call, messages, tools, trace)
            if not reply and not tools.created:
                raise RuntimeError("Gemini không trả lời sau khi gọi tool")
        except Exception as e:
            if FALLBACK_CLIENT is None:
                raise
            if not isinstance(e, RuntimeError):
                _gemini_down_until = time.time() + GEMINI_COOLDOWN
            # Chạy lại CẢ lượt bằng provider dự phòng (không trộn provider giữa các vòng); tool đã gọi
            # được ghi nhớ nên không gọi lại service
            logger.warning("Coach chuyển sang provider dự phòng (%s): %s", settings.coach_fallback_model, e)
            reply, model_used = _agent_loop(_fallback_call, messages, tools, trace)
        if not reply and tools.created:
            # Model đã tạo bài nhưng không viết lời: ghép câu trả lời từ bài vừa tạo (không phí lượt đã gọi)
            c = tools.created[-1]
            reply = f"Mình đã tạo bài luyện **{c['name']}** ({c['n']} câu) cho bạn."
        if not reply:
            raise RuntimeError("LLM không trả lời sau khi gọi tool")
        reply = _strip_tool_names(reply)
        actions = _practice_actions(tools, db, user_id, reply)
        if tools.replanned and tools.replanned.get("started"):
            actions.append(CoachAction(type="path_updated", label="Xem lộ trình mới", href="/journey",
                                       meta={"note": tools.replanned["note"]}))
        # Hỏi về một bài → luyện chủ đề yếu nhất của bài đó
        report = tools.memo.get("get_attempt_report{}")
        weak = (report or {}).get("weakest_topics") if isinstance(report, dict) else None
        if not actions and weak:
            w = weak[0]
            action = CoachAction(type="open_link", label=f"Luyện 10 câu {w['name']}",
                                 href="/practice/targeted?" + urlencode({"type": "grammar", "id": w["id"],
                                                                         "name": w["name"], "n": 10}),
                                 meta={"topic": w["name"], "n": 10, "minutes": _minutes(10, False)})
            actions = _log_link(db, user_id, action, reply, "attempt_weak", ("grammar_topic", w["id"]))
        # Đã xem lộ trình → nút mặc định là nhiệm vụ đang làm (cùng đích với Tổng quan / Lộ trình)
        if not actions and "get_learning_path{}" in tools.memo:
            actions = _log_link(db, user_id, _path_action(tools.path), reply, "path_task", _path_dim(tools.path))
        # Model không tự tạo bài luyện → gắn nút luyện cho gợi ý số 1 (đã lấy ở vòng tool, không tốn lượt)
        suggested = tools.memo.get("get_next_actions{}")
        if not actions and isinstance(suggested, list) and suggested:
            top = suggested[0]
            actions = _log_link(db, user_id, _link_action(top), reply, "next_action", (top["dimension_type"], top["id"]))
        # Hỏi về lỗi: gắn nút luyện, chỉ chọn trong next-actions (đã lọc chủ đề đủ câu), ưu tiên
        # chủ đề đang sai lặp lại (không tốn lượt LLM)
        errors = next((v for k, v in tools.memo.items() if k.startswith("get_error_profile")), None)
        recurring = (errors or {}).get("recurring") if isinstance(errors, dict) else None
        if not actions and recurring:
            options = tools.run("get_next_actions", {}, trace)
            if isinstance(options, list) and options:
                worst = [r["name"] for r in sorted(recurring, key=lambda r: -r["wrong_in_last_10"])]
                pick = next((o for name in worst for o in options if o["name"] == name), options[0])
                actions = _log_link(db, user_id, _link_action(pick), reply, "next_action",
                                    (pick["dimension_type"], pick["id"]))
        response = ChatResponse(reply=reply, tool_trace=trace, model_used=model_used, actions=actions)
    except Exception as e:
        logger.warning("Coach dùng fallback: %s", e)
        response = (_fallback_brief(tools, trace, db, user_id) if req.brief
                    else _fallback(tools, trace, question, db, user_id))
        # Bài luyện đã tạo trước khi lỗi vẫn giữ nút mở (thay cho link gợi ý chung)
        if tools.created:
            response.actions = _practice_actions(tools, db, user_id, response.reply)

    if not response.fallback:  # fallback không cache để lần sau vẫn thử LLM
        _cache[key] = (time.time(), response)
    return response


@router.post("/chat", response_model=ChatResponse)
def chat(
    req: ChatRequest,
    user: dict = Depends(get_current_user),
    authorization: str = Header(None),
    db: Session = Depends(get_db),
):
    """Chạy trọn một lượt rồi trả kết quả (dùng cho bộ đánh giá E3 / client không cần hiện từng bước)."""
    return _answer(req, user["sub"], authorization, db)


# Run đang chạy / vừa xong lưu ở Redis (hết hạn sau RUN_TTL): luồng nền chạy ở bản ai-svc nhận POST, còn
# GET thăm dò có thể rơi vào bản khác khi scale qua Traefik, hoặc tới sau khi ai-svc khởi động lại
_redis = redis.Redis.from_url(settings.redis_url, decode_responses=True, socket_timeout=3)


def _run_key(run_id: str) -> str:
    return f"coach:run:{run_id}"


def _save_run(run_id: str, user_id: str, status: str, steps: list[ToolTrace],
              result: ChatResponse | None = None) -> None:
    _redis.set(_run_key(run_id), json.dumps({
        "user": user_id, "status": status, "steps": [s.model_dump() for s in steps],
        "result": result.model_dump() if result else None,
    }), ex=RUN_TTL)


class _RunSteps(list):
    """Các bước của một run: thêm bước / bước xong thì ghi lại vào Redis để trang Coach thấy tiến độ."""

    def __init__(self, run_id: str, user_id: str):
        super().__init__()
        self.run_id, self.user_id = run_id, user_id

    def flush(self) -> None:
        try:
            _save_run(self.run_id, self.user_id, "running", self)
        except redis.RedisError as e:  # chỉ mất phần hiện tiến độ, lượt hỏi vẫn chạy tiếp
            logger.warning("Không ghi được tiến độ Coach run %s: %s", self.run_id, e)

    def append(self, step) -> None:
        super().append(step)
        self.flush()

    def extend(self, steps) -> None:
        super().extend(steps)
        self.flush()


def _run_worker(steps: _RunSteps, req: ChatRequest, user_id: str, authorization: str):
    db = SessionLocal()
    try:
        result = _answer(req, user_id, authorization, db, steps)
    except Exception as e:  # lỗi ngoài dự kiến (DB…) → vẫn kết thúc run để trang Coach không chờ mãi
        logger.exception("Coach run lỗi: %s", e)
        result = ChatResponse(reply="AI Coach đang gặp sự cố. Bạn thử lại sau ít phút nhé.",
                              tool_trace=list(steps), fallback=True)
    finally:
        db.close()
    for attempt in range(3):  # Redis chập chờn: thử lại, nếu không trang Coach chờ tới hết thời gian
        try:
            _save_run(steps.run_id, user_id, "done", steps, result)
            return
        except redis.RedisError as e:
            logger.warning("Không ghi được kết quả Coach run %s (lần %d): %s", steps.run_id, attempt + 1, e)
            time.sleep(1)


@router.post("/runs", response_model=RunState, status_code=202)
def start_run(req: ChatRequest, user: dict = Depends(get_current_user), authorization: str = Header(None)):
    """Bắt đầu một lượt Coach chạy nền; trang Coach thăm dò GET /runs/{id} để hiện từng bước."""
    steps = _RunSteps(uuid.uuid4().hex, user["sub"])
    try:
        _save_run(steps.run_id, user["sub"], "running", steps)
    except redis.RedisError as e:
        logger.error("Redis không dùng được cho Coach run: %s", e)
        raise HTTPException(status_code=503, detail="AI Coach tạm thời không khả dụng, bạn thử lại sau ít phút.")
    threading.Thread(target=_run_worker, args=(steps, req, user["sub"], authorization), daemon=True).start()
    return RunState(id=steps.run_id, status="running")


@router.get("/runs/{run_id}", response_model=RunState)
def get_run(run_id: str, user: dict = Depends(get_current_user)):
    try:
        raw = _redis.get(_run_key(run_id))
    except redis.RedisError as e:
        logger.warning("Không đọc được Coach run %s: %s", run_id, e)
        raise HTTPException(status_code=503, detail="AI Coach tạm thời không khả dụng, bạn thử lại sau ít phút.")
    run = json.loads(raw) if raw else None
    if not run or run["user"] != user["sub"]:
        raise HTTPException(status_code=404, detail="Không tìm thấy lượt hỏi (có thể đã hết hạn)")
    return RunState(id=run_id, status=run["status"], steps=run["steps"], result=run["result"])


@router.get("/recommendations/stats")
def recommendation_stats(user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    """FR-20: số gợi ý Coach đưa ra, tỉ lệ người học bấm theo và tỉ lệ làm xong (nộp bài mở từ gợi ý),
    chia theo nguồn gợi ý (cho admin)."""
    if "admin" not in (user.get("roles") or []):
        raise HTTPException(status_code=403, detail="Chỉ admin xem được")
    rows = (db.query(RecommendationLog.source, func.count(),
                     func.count().filter(RecommendationLog.was_accepted.is_(True)),
                     func.count().filter(RecommendationLog.completed_at.isnot(None)))
            .group_by(RecommendationLog.source).all())

    def rate(part: int, whole: int) -> float:
        return round(part / whole * 100, 1) if whole else 0.0

    by_source = [{"source": src or "unknown", "total": n, "accepted": acc, "accept_rate": rate(acc, n),
                  "completed": done, "complete_rate": rate(done, n)} for src, n, acc, done in rows]
    total = sum(r["total"] for r in by_source)
    accepted = sum(r["accepted"] for r in by_source)
    completed = sum(r["completed"] for r in by_source)
    return {"total": total, "accepted": accepted, "accept_rate": rate(accepted, total),
            "completed": completed, "complete_rate": rate(completed, total), "by_source": by_source}


class RecommendationCompleted(BaseModel):
    user_id: uuid.UUID
    attempt_id: uuid.UUID


@router.post("/internal/recommendations/{rec_id}/completed", status_code=204)
def complete_recommendation(rec_id: uuid.UUID, body: RecommendationCompleted, db: Session = Depends(get_db),
                            x_internal_secret: str = Header(None)):
    """FR-20 tầng 2 (practice-svc gọi sau khi lưu bài): học viên đã nộp bài mở từ gợi ý này.
    Chỉ nhận gợi ý của đúng học viên đó; lần nộp đầu tiên được ghi, nộp lại không đổi. Nộp bài thì cũng tính là đã bấm theo."""
    if x_internal_secret != settings.internal_secret:
        raise HTTPException(status_code=401, detail="Sai hoặc thiếu x-internal-secret")
    rec = db.query(RecommendationLog).filter(
        RecommendationLog.id == rec_id, RecommendationLog.user_id == body.user_id).first()
    if not rec:
        raise HTTPException(status_code=404, detail="Không tìm thấy gợi ý của học viên này")
    rec.was_accepted = True
    if rec.completed_at is None:
        rec.completed_at = datetime.utcnow()
        rec.completed_attempt_id = body.attempt_id
    db.commit()


@router.post("/recommendations/{rec_id}/accept", status_code=204)
def accept_recommendation(rec_id: uuid.UUID, user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    rec = db.query(RecommendationLog).filter(
        RecommendationLog.id == rec_id, RecommendationLog.user_id == uuid.UUID(user["sub"])).first()
    if not rec:
        raise HTTPException(status_code=404, detail="Không tìm thấy gợi ý")
    rec.was_accepted = True
    db.commit()
