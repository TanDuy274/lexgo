"""
POST /admin/recompute — replay toàn bộ answer_events (theo submitted_at) để tính lại
skill_mastery / skill_mastery_history / question_calibration từ đầu, dùng đúng các hàm
thuần ở app/services/mastery.py (khớp 100% với logic consumer).

question_calibration LUÔN replay toàn cục (mọi user) vì b là độ khó dùng chung cho mọi
người trả lời cùng 1 câu hỏi — chỉ giới hạn theo user_id ở phần skill_mastery/history được
GHI LẠI, không giới hạn dữ liệu được xét khi tính toán (nếu không sẽ làm sai lệch độ khó
câu hỏi cho tất cả user khác).
"""
import os
import time
import uuid
from typing import Optional

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.models.mastery import (
    AnswerEvent,
    SkillMastery,
    SkillMasteryHistory,
    QuestionCalibration,
)
from app.services import mastery
from app.services.aggregates import LISTENING_FORMAT, listening_format_ids
from app.services.content_client import ContentUnavailable, exam_pool_ids

router = APIRouter()

INTERNAL_SECRET = os.getenv("INTERNAL_SECRET", "lexgo-internal-secret-2026")


class RecomputeRequest(BaseModel):
    user_id: Optional[uuid.UUID] = None


def _check_internal_secret(secret: Optional[str]):
    if secret != INTERNAL_SECRET:
        raise HTTPException(status_code=401, detail="Sai hoặc thiếu x-internal-secret")


@router.post("/admin/recompute")
def recompute(
    body: RecomputeRequest = RecomputeRequest(),
    x_internal_secret: Optional[str] = Header(None),
):
    _check_internal_secret(x_internal_secret)
    start = time.monotonic()

    db: Session = SessionLocal()
    # Câu kho đề lấy từ content-svc TRƯỚC khi xoá gì: không lấy được thì dừng, dữ liệu cũ còn nguyên
    try:
        all_question_ids = {row[0] for row in db.query(AnswerEvent.question_id).distinct().all()}
        exam_ids = exam_pool_ids(all_question_ids)
    except ContentUnavailable as e:
        db.close()
        raise HTTPException(status_code=503, detail=f"Không lấy được kho câu hỏi từ content-svc: {e}")
    try:
        # Khoá để không đụng độ với consumer đang xử lý event trực tiếp (xem cùng lock
        # ở attempt_consumer.py) — recompute và luồng live không được xen kẽ ghi đè nhau.
        db.execute(
            text("SELECT pg_advisory_xact_lock(hashtext('analytics_mastery_write')::bigint)")
        )

        db.query(QuestionCalibration).delete()

        skill_mastery_q = db.query(SkillMastery)
        history_q = db.query(SkillMasteryHistory)
        if body.user_id is not None:
            skill_mastery_q = skill_mastery_q.filter(SkillMastery.user_id == body.user_id)
            history_q = history_q.filter(SkillMasteryHistory.user_id == body.user_id)
        skill_mastery_q.delete(synchronize_session=False)
        history_q.delete(synchronize_session=False)

        # Câu trong cùng 1 bài có cùng submitted_at: thêm khóa phụ cố định, nếu không Postgres trả thứ tự tùy ý
        # và mỗi lần tính lại cho kết quả khác (b cập nhật theo thứ tự câu) — phát hiện 06/10.
        events = (
            db.query(AnswerEvent)
            .order_by(AnswerEvent.submitted_at.asc(), AnswerEvent.attempt_id, AnswerEvent.created_at, AnswerEvent.id)
            .all()
        )
        # Chỉ tính lần đầu gặp câu đề đo (cùng quy tắc consumer, aggregates.repeated_exam_items):
        # (user, câu kho đề) → thời điểm nộp lượt đầu tiên có câu đó. exam_ids lấy ở đầu hàm.
        first_seen: dict = {}
        skipped_repeats = 0

        calib_cache: dict = {}  # question_id -> {b, n_responses, n_correct}
        mastery_cache: dict = {}  # (user_id, dim_type, dim_id) -> {theta, se, n_answers}

        def get_mastery_state(uid, dim_type, dim_id):
            key = (uid, dim_type, dim_id)
            if key not in mastery_cache:
                mastery_cache[key] = {"theta": 0.0, "se": None, "n_answers": 0}
            return mastery_cache[key]

        def flush_history(attempt_id, attempt_user_id, snapshot_at, touched):
            if attempt_id is None or body.user_id is not None and attempt_user_id != body.user_id:
                return
            for dim_type, dim_id in touched:
                state = mastery_cache[(attempt_user_id, dim_type, dim_id)]
                mean_b = _mean_b_from_cache(calib_cache, dim_type, dim_id, events)
                db.add(SkillMasteryHistory(
                    user_id=attempt_user_id,
                    dimension_type=dim_type,
                    dimension_id=dim_id,
                    theta=state["theta"],
                    se=state["se"],
                    mastery_pct=mastery.mastery_pct(state["theta"], mean_b),
                    n_answers=state["n_answers"],
                    attempt_id=attempt_id,
                    snapshot_at=snapshot_at,
                ))

        users_in_scope = set()
        current_attempt_id = None
        current_attempt_user = None
        current_attempt_submitted_at = None
        touched_this_attempt: set = set()
        answers_in_attempt: dict = {}  # (dim_type, dim_id) -> số câu đã xử lý trong attempt hiện tại

        for e in events:
            if current_attempt_id is not None and e.attempt_id != current_attempt_id:
                flush_history(current_attempt_id, current_attempt_user, current_attempt_submitted_at, touched_this_attempt)
                touched_this_attempt = set()
                answers_in_attempt = {}

            current_attempt_id = e.attempt_id
            current_attempt_user = e.user_id
            current_attempt_submitted_at = e.submitted_at

            if e.question_id in exam_ids:
                seen_at = first_seen.setdefault((e.user_id, e.question_id), e.submitted_at)
                if seen_at < e.submitted_at:
                    skipped_repeats += 1
                    continue

            if e.question_id not in calib_cache:
                calib_cache[e.question_id] = {
                    "b": mastery.init_b(e.difficulty),
                    "n_responses": 0,
                    "n_correct": 0,
                    "part_id": e.part_id,
                    "grammar_topic_ids": list(e.grammar_topic_ids or []),
                    "listening_format_ids": listening_format_ids(e.part_id, e.format_ids),
                }
            calib = calib_cache[e.question_id]
            b_before = calib["b"]
            c = mastery.c_for_part(e.part_id)
            y = 1 if e.is_correct else 0

            part_state = get_mastery_state(e.user_id, "part", e.part_id)
            p_part = mastery.prob(part_state["theta"], b_before, c)

            calib["b"] = mastery.update_b(b_before, calib["n_responses"], y, p_part)
            calib["n_responses"] += 1
            calib["n_correct"] += y

            part_key = ("part", e.part_id)
            part_state["theta"], part_state["se"] = mastery.update_theta_se(
                part_state["theta"], part_state["se"], y, b_before, c,
                mastery.attempt_drift(answers_in_attempt.get(part_key, 0)),
            )
            answers_in_attempt[part_key] = answers_in_attempt.get(part_key, 0) + 1
            part_state["n_answers"] += 1

            in_scope = body.user_id is None or e.user_id == body.user_id
            if in_scope:
                users_in_scope.add(e.user_id)
                touched_this_attempt.add(("part", e.part_id))

            for gid in e.grammar_topic_ids or []:
                topic_state = get_mastery_state(e.user_id, "grammar_topic", gid)
                topic_key = ("grammar_topic", gid)
                topic_state["theta"], topic_state["se"] = mastery.update_theta_se(
                    topic_state["theta"], topic_state["se"], y, b_before, c,
                    mastery.attempt_drift(answers_in_attempt.get(topic_key, 0)),
                )
                answers_in_attempt[topic_key] = answers_in_attempt.get(topic_key, 0) + 1
                topic_state["n_answers"] += 1
                if in_scope:
                    touched_this_attempt.add(("grammar_topic", gid))

            for fid in listening_format_ids(e.part_id, e.format_ids):
                fmt_state = get_mastery_state(e.user_id, LISTENING_FORMAT, fid)
                fmt_key = (LISTENING_FORMAT, fid)
                fmt_state["theta"], fmt_state["se"] = mastery.update_theta_se(
                    fmt_state["theta"], fmt_state["se"], y, b_before, c,
                    mastery.attempt_drift(answers_in_attempt.get(fmt_key, 0)),
                )
                answers_in_attempt[fmt_key] = answers_in_attempt.get(fmt_key, 0) + 1
                fmt_state["n_answers"] += 1
                if in_scope:
                    touched_this_attempt.add(fmt_key)

        flush_history(current_attempt_id, current_attempt_user, current_attempt_submitted_at, touched_this_attempt)

        for qid, c in calib_cache.items():
            db.add(QuestionCalibration(
                question_id=qid, b=c["b"], n_responses=c["n_responses"], n_correct=c["n_correct"]
            ))

        for (uid, dim_type, dim_id), state in mastery_cache.items():
            if state["n_answers"] == 0:
                continue
            if body.user_id is not None and uid != body.user_id:
                continue
            db.add(SkillMastery(
                user_id=uid, dimension_type=dim_type, dimension_id=dim_id,
                theta=state["theta"], se=state["se"], n_answers=state["n_answers"],
            ))

        db.commit()
        duration_ms = int((time.monotonic() - start) * 1000)
        return {
            "users": len(users_in_scope),
            "answers": len(events),
            "skipped_repeats": skipped_repeats,  # câu đề đo làm lại, không tính vào năng lực
            "duration_ms": duration_ms,
        }
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def _mean_b_from_cache(calib_cache: dict, dim_type: str, dim_id: int, events) -> float:
    """Bản in-memory của compute_mean_b (aggregates.py query DB, ở đây replay chưa commit
    nên phải tính từ calib_cache đang xử lý dở trong RAM)."""
    b_values = []
    for qid, c in calib_cache.items():
        if dim_type == "part" and c["part_id"] == dim_id:
            b_values.append(c["b"])
        elif dim_type == "grammar_topic" and dim_id in (c["grammar_topic_ids"] or []):
            b_values.append(c["b"])
        elif dim_type == LISTENING_FORMAT and dim_id in c["listening_format_ids"]:
            b_values.append(c["b"])
    return sum(b_values) / len(b_values) if b_values else 0.0
