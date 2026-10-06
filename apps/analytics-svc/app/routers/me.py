"""
/me/* — API năng lực người học cho web-client (trang "Năng lực của tôi", báo cáo sau bài,
"Học gì tiếp") và AI Coach (ai-svc gọi thẳng, chuyển tiếp bearer token của người dùng).
Hợp đồng đã đóng băng ở docs/api-contracts/analytics-v2.md — response phải khớp đúng tên/
kiểu field, chỉ được thêm, không đổi/xóa.
"""
import logging
import uuid
from datetime import datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.core.database import get_db
from app.models.mastery import (
    AnswerEvent,
    SkillMastery,
    SkillMasteryHistory,
    ProcessedAttempt,
)
from app.models.analytics import ScorePrediction
from app.services import mastery
from app.services.prediction import skill_prediction, total_prediction
from app.services.content_client import ContentUnavailable
from app.services.aggregates import (
    repeated_exam_items,
    question_b_values,
    compute_mean_b,
    compute_trend_7d,
    latest_mastery_pct_before,
    wrong_in_last_n,
    practiced_in_last_hours,
    dominant_part_for_topic,
    dominant_listening_part,
    GROUPED_LISTENING_PARTS,
    get_format_names,
    get_grammar_topic_names,
    LISTENING_FORMAT,
    available_question_count,
    MIN_QUESTIONS_FOR_RECOMMENDATION,
)
from app.services.error_classification import (
    ERROR_TYPES,
    get_personal_median_time,
    classify_error,
)
from app.services.toeic_format import (
    PART_QUESTION_COUNTS,
    LISTENING_PARTS,
    READING_PARTS,
    part_name,
)
from app.services.wma import compute_wma_total

logger = logging.getLogger(__name__)
router = APIRouter()


def _iso_z(dt: datetime) -> str:
    return dt.isoformat() + ("Z" if dt.tzinfo is None else "")


def get_current_user_id(payload: dict = Depends(get_current_user)) -> uuid.UUID:
    try:
        return uuid.UUID(str(payload["sub"]))
    except (KeyError, ValueError, TypeError):
        raise HTTPException(
            status_code=401, detail="Token không hợp lệ (thiếu hoặc sai định dạng sub)"
        )


def _dimension_name(dimension_type: str, dimension_id: int, topic_names: dict, format_names: dict | None = None) -> str:
    if dimension_type == "part":
        return part_name(dimension_id)
    if dimension_type == LISTENING_FORMAT:
        return (format_names or {}).get(dimension_id, f"Dạng {dimension_id} (Nghe)")
    return topic_names.get(dimension_id, f"Topic {dimension_id}")


# ---------------------------------------------------------------------------
# 1. GET /me/mastery
# ---------------------------------------------------------------------------
@router.get("/mastery")
def get_mastery(
    user_id: uuid.UUID = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    rows = db.query(SkillMastery).filter(SkillMastery.user_id == user_id).all()
    if not rows:
        return {
            "overall": None,
            "parts": [],
            "grammar_topics": [],
            "listening_formats": [],
            "updated_at": _iso_z(datetime.utcnow()),
        }

    part_rows = [r for r in rows if r.dimension_type == "part"]
    topic_rows = [r for r in rows if r.dimension_type == "grammar_topic"]
    format_rows = [r for r in rows if r.dimension_type == LISTENING_FORMAT]
    topic_names = get_grammar_topic_names([r.dimension_id for r in topic_rows])
    format_names = get_format_names([r.dimension_id for r in format_rows])

    def build(r) -> dict:
        theta = float(r.theta)
        se = float(r.se) if r.se is not None else None
        mean_b = compute_mean_b(db, r.dimension_type, r.dimension_id)
        pct = mastery.mastery_pct(theta, mean_b)
        return {
            "dimension_id": r.dimension_id,
            "name": _dimension_name(r.dimension_type, r.dimension_id, topic_names, format_names),
            "theta": round(theta, 2),
            "se": round(se, 2) if se is not None else None,
            "mastery_pct": round(pct, 1),
            "n_answers": r.n_answers,
            "trend_7d": compute_trend_7d(
                db, user_id, r.dimension_type, r.dimension_id, pct
            ),
        }

    parts = sorted((build(r) for r in part_rows), key=lambda d: d["dimension_id"])
    grammar_topics = sorted(
        (build(r) for r in topic_rows), key=lambda d: d["dimension_id"]
    )
    # Listening theo dạng câu (Part 1–4; Part 3 + 4 dùng chung dạng câu), yếu trước
    listening_formats = sorted((build(r) for r in format_rows), key=lambda d: d["mastery_pct"])

    total_n = sum(r.n_answers for r in part_rows)
    overall = None
    if total_n > 0:
        theta_overall = sum(float(r.theta) * r.n_answers for r in part_rows) / total_n
        sum_pq = sum(1.0 / (float(r.se) ** 2) for r in part_rows if r.se)
        se_overall = mastery.se_from_sum_pq(sum_pq) if sum_pq > 0 else None
        pct_overall = sum(d["mastery_pct"] * r.n_answers for d, r in zip(parts, part_rows)) / total_n
        overall = {
            "theta": round(theta_overall, 2),
            "se": round(se_overall, 2) if se_overall is not None else None,
            "mastery_pct": round(pct_overall, 1),
            "n_answers": total_n,
        }

    return {
        "overall": overall,
        "parts": parts,
        "grammar_topics": grammar_topics,
        "listening_formats": listening_formats,
        "updated_at": _iso_z(datetime.utcnow()),
    }


# ---------------------------------------------------------------------------
# C2. GET /me/strengths  (docs/api-contracts/adaptive-path.md)
# ---------------------------------------------------------------------------
STRENGTH_RULE = {"min_mastery_pct": 70, "min_answers": 20, "max_se": 0.5}
MAX_STRENGTHS = 5


@router.get("/strengths")
def get_strengths(
    user_id: uuid.UUID = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    """Điểm mạnh = chiều năng lực đã chắc chắn tốt: mastery cao, đủ câu, SE đủ nhỏ.
    Dùng lại đúng các dòng của /me/mastery để số liệu hai nơi luôn khớp."""
    m = get_mastery(user_id=user_id, db=db)
    rows = [("part", d) for d in m["parts"]] + [("grammar_topic", d) for d in m["grammar_topics"]]
    strengths = [
        {
            "dimension_type": dim_type,
            "dimension_id": d["dimension_id"],
            "name": d["name"],
            "mastery_pct": d["mastery_pct"],
            "n_answers": d["n_answers"],
            "se": d["se"],
            "trend_7d": d["trend_7d"],
        }
        for dim_type, d in rows
        if d["mastery_pct"] >= STRENGTH_RULE["min_mastery_pct"]
        and d["n_answers"] >= STRENGTH_RULE["min_answers"]
        and d["se"] is not None
        and d["se"] <= STRENGTH_RULE["max_se"]
    ]
    strengths.sort(key=lambda x: (-x["mastery_pct"], x["dimension_type"], x["dimension_id"]))
    return {
        "strengths": strengths[:MAX_STRENGTHS],
        "rule": STRENGTH_RULE,
        "generated_at": _iso_z(datetime.utcnow()),
    }


# ---------------------------------------------------------------------------
# 2. GET /me/mastery/history
# ---------------------------------------------------------------------------
@router.get("/mastery/history")
def get_mastery_history(
    dimension: str = Query(..., pattern="^(part|grammar_topic)$"),
    ids: Optional[str] = Query(None),
    days: int = Query(30, ge=1, le=3650),
    user_id: uuid.UUID = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    if ids:
        try:
            dim_ids = [int(x) for x in ids.split(",") if x.strip()]
        except ValueError:
            raise HTTPException(status_code=422, detail="`ids` phải là danh sách số nguyên phân cách dấu phẩy")
    else:
        current_rows = (
            db.query(SkillMastery)
            .filter(SkillMastery.user_id == user_id, SkillMastery.dimension_type == dimension)
            .all()
        )
        scored = [
            (r.dimension_id, mastery.mastery_pct(float(r.theta), compute_mean_b(db, dimension, r.dimension_id)))
            for r in current_rows
        ]
        scored.sort(key=lambda x: x[1])
        dim_ids = [d for d, _ in scored[:3]]

    cutoff = datetime.utcnow() - timedelta(days=days)
    topic_names = get_grammar_topic_names(dim_ids) if dimension == "grammar_topic" else {}

    series = []
    for dim_id in dim_ids:
        points = (
            db.query(SkillMasteryHistory)
            .filter(
                SkillMasteryHistory.user_id == user_id,
                SkillMasteryHistory.dimension_type == dimension,
                SkillMasteryHistory.dimension_id == dim_id,
                SkillMasteryHistory.snapshot_at >= cutoff,
            )
            .order_by(SkillMasteryHistory.snapshot_at.asc())
            .all()
        )
        if not points:
            continue
        series.append({
            "dimension_id": dim_id,
            "name": _dimension_name(dimension, dim_id, topic_names),
            "points": [
                {
                    "t": _iso_z(p.snapshot_at),
                    "mastery_pct": round(float(p.mastery_pct), 1),
                    "n_answers": p.n_answers,
                    "attempt_id": str(p.attempt_id),
                }
                for p in points
            ],
        })

    return {"dimension": dimension, "series": series}


# ---------------------------------------------------------------------------
# 3. GET /me/prediction
# ---------------------------------------------------------------------------
def _float_or_none(v) -> Optional[float]:
    return float(v) if v is not None else None


def _part_b_values(db: Session) -> dict[int, list[float]]:
    return {pid: question_b_values(db, "part", pid) for pid in PART_QUESTION_COUNTS}


def _predict_skills(states: dict, n_by_part: dict, b_values: dict):
    """(listening, reading, total) từ θ/SE từng Part — dùng chung /me/prediction và C9.
    states: part_id → (θ, SE); n_by_part: part_id → số câu đã làm."""
    l_n = sum(n_by_part.get(p, 0) for p in LISTENING_PARTS)
    r_n = sum(n_by_part.get(p, 0) for p in READING_PARTS)

    # Chưa làm câu nào của riêng 1 kỹ năng thì trả null cho kỹ năng đó (không suy ra điểm
    # từ theta=0/se=1 mặc định) — vd. user chỉ luyện Reading thì Listening vẫn phải là null.
    listening = (
        {**skill_prediction(LISTENING_PARTS, states, b_values), "n_answers": l_n} if l_n > 0 else None
    )
    reading = (
        {**skill_prediction(READING_PARTS, states, b_values), "n_answers": r_n} if r_n > 0 else None
    )

    # total chỉ có ý nghĩa khi CẢ HAI kỹ năng đều có dữ liệu thật — cộng 1 nửa thật với 1
    # nửa suy diễn sẽ ra một "điểm tổng" trông như thật nhưng vô căn cứ.
    total = total_prediction(listening, reading) if listening and reading else None
    return listening, reading, total


@router.get("/prediction")
def get_prediction(
    target: Optional[int] = Query(None, ge=10, le=990),
    user_id: uuid.UUID = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    part_rows = {
        r.dimension_id: r
        for r in db.query(SkillMastery)
        .filter(SkillMastery.user_id == user_id, SkillMastery.dimension_type == "part")
        .all()
    }

    # Chưa có câu trả lời nào (theta/se toàn là giá trị mặc định) thì không có gì để dự
    # đoán — trả null thay vì một con số tính ra từ theta=0/se=1 mặc định (nhìn như điểm
    # thật nhưng vô nghĩa, đặc biệt nguy hiểm khi AI Coach đọc thẳng field này).
    n_answers = sum(r.n_answers for r in part_rows.values())
    if n_answers == 0:
        return {
            "method": "irt_expected",
            "confidence": "none",
            "listening": None,
            "reading": None,
            "total": None,
            "wma_total": None,
            "target_score": None,
            "gap_to_target": None,
            "n_answers": 0,
            "predicted_at": _iso_z(datetime.utcnow()),
        }

    listening, reading, total = _predict_skills(
        {pid: (float(r.theta), _float_or_none(r.se)) for pid, r in part_rows.items()},
        {pid: r.n_answers for pid, r in part_rows.items()},
        _part_b_values(db),
    )
    total_point = total["point"] if total is not None else None

    confidence = "low" if n_answers < 30 else ("medium" if n_answers <= 100 else "high")

    recent_preds = (
        db.query(ScorePrediction)
        .filter(ScorePrediction.user_id == user_id)
        .order_by(ScorePrediction.predicted_at.desc())
        .limit(3)
        .all()
    )

    return {
        "method": "irt_expected",
        "confidence": confidence,
        "listening": listening,
        "reading": reading,
        "total": total,
        "wma_total": compute_wma_total(recent_preds),
        "target_score": target if total_point is not None else None,
        "gap_to_target": (target - total_point) if (target is not None and total_point is not None) else None,
        "n_answers": n_answers,
        "predicted_at": _iso_z(datetime.utcnow()),
    }


# ---------------------------------------------------------------------------
# C9. GET /me/prediction/history  (docs/api-contracts/adaptive-path.md)
# ---------------------------------------------------------------------------
def _interval_only(skill: Optional[dict]) -> Optional[dict]:
    return {k: skill[k] for k in ("point", "low", "high")} if skill else None


@router.get("/prediction/history")
def get_prediction_history(
    days: int = Query(90, ge=1, le=3650),
    user_id: uuid.UUID = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    """Điểm dự đoán tại mỗi attempt có snapshot Part: lấy θ/SE mới nhất của từng Part TẠI thời
    điểm đó rồi tính đúng như /me/prediction. Độ khó câu hỏi (b) dùng hiệu chỉnh hiện tại —
    không lưu lịch sử b, và dùng chung 1 thang b giúp các điểm so sánh được với nhau."""
    rows = (
        db.query(SkillMasteryHistory)
        .filter(
            SkillMasteryHistory.user_id == user_id,
            SkillMasteryHistory.dimension_type == "part",
        )
        .order_by(SkillMasteryHistory.snapshot_at.asc(), SkillMasteryHistory.attempt_id)
        .all()
    )
    if not rows:
        return {"points": []}

    cutoff = datetime.utcnow() - timedelta(days=days)
    b_values = _part_b_values(db)
    states: dict[int, tuple] = {}
    n_by_part: dict[int, int] = {}
    points = []

    # Snapshot trước cutoff vẫn phải duyệt để có trạng thái các Part tại đầu khoảng thời gian.
    i = 0
    while i < len(rows):
        attempt_id, snapshot_at = rows[i].attempt_id, rows[i].snapshot_at
        while i < len(rows) and rows[i].attempt_id == attempt_id:
            r = rows[i]
            states[r.dimension_id] = (float(r.theta), _float_or_none(r.se))
            n_by_part[r.dimension_id] = r.n_answers
            i += 1
        if snapshot_at < cutoff:
            continue
        listening, reading, total = _predict_skills(states, n_by_part, b_values)
        points.append({
            "t": _iso_z(snapshot_at),
            "attempt_id": str(attempt_id),
            "listening": _interval_only(listening),
            "reading": _interval_only(reading),
            "total": total,
        })

    return {"points": points}


# ---------------------------------------------------------------------------
# 4. GET /me/attempts/{attempt_id}/report
# ---------------------------------------------------------------------------
@router.get("/attempts/{attempt_id}/report")
def get_attempt_report(
    attempt_id: uuid.UUID,
    user_id: uuid.UUID = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    processed = (
        db.query(ProcessedAttempt)
        .filter(ProcessedAttempt.attempt_id == attempt_id)
        .first()
    )
    if processed is None:
        return JSONResponse(status_code=202, content={"status": "processing"})
    if processed.user_id is not None and processed.user_id != user_id:
        raise HTTPException(status_code=404, detail="Không tìm thấy attempt")

    events = (
        db.query(AnswerEvent)
        .filter(AnswerEvent.attempt_id == attempt_id)
        .order_by(AnswerEvent.created_at.asc())
        .all()
    )

    total = len(events)
    correct = sum(1 for e in events if e.is_correct)
    avg_time = (sum(e.time_spent_seconds for e in events) / total) if total else 0.0

    by_part_map: dict[int, dict] = {}
    by_topic_map: dict[int, dict] = {}
    touched_dims: set = set()
    for e in events:
        bp = by_part_map.setdefault(e.part_id, {"total": 0, "correct": 0})
        bp["total"] += 1
        bp["correct"] += 1 if e.is_correct else 0
        touched_dims.add(("part", e.part_id))
        for gid in e.grammar_topic_ids or []:
            bt = by_topic_map.setdefault(gid, {"total": 0, "correct": 0})
            bt["total"] += 1
            bt["correct"] += 1 if e.is_correct else 0
            touched_dims.add(("grammar_topic", gid))

    topic_names = get_grammar_topic_names(list(by_topic_map.keys()))

    by_part = [
        {"dimension_id": pid, "name": part_name(pid), "total": v["total"], "correct": v["correct"]}
        for pid, v in sorted(by_part_map.items())
    ]
    by_grammar_topic = [
        {"dimension_id": tid, "name": topic_names.get(tid, f"Topic {tid}"), "total": v["total"], "correct": v["correct"]}
        for tid, v in by_topic_map.items()
    ]

    # mastery_changes: "after" = snapshot ghi bởi CHÍNH attempt này; "before" = snapshot
    # gần nhất TRƯỚC đó (hoặc baseline trung tính 50% nếu đây là lần đầu chạm dimension).
    mastery_changes = []
    mastery_before_by_dim: dict = {}
    for dim_type, dim_id in touched_dims:
        after_row = (
            db.query(SkillMasteryHistory)
            .filter(
                SkillMasteryHistory.user_id == user_id,
                SkillMasteryHistory.dimension_type == dim_type,
                SkillMasteryHistory.dimension_id == dim_id,
                SkillMasteryHistory.attempt_id == attempt_id,
            )
            .first()
        )
        if after_row is None:
            continue
        before_pct = latest_mastery_pct_before(db, user_id, dim_type, dim_id, after_row.snapshot_at)
        if before_pct is None:
            before_pct = 50.0
        after_pct = float(after_row.mastery_pct)
        mastery_before_by_dim[(dim_type, dim_id)] = before_pct
        mastery_changes.append({
            "dimension_type": dim_type,
            "dimension_id": dim_id,
            "name": _dimension_name(dim_type, dim_id, topic_names),
            "before_pct": round(before_pct, 1),
            "after_pct": round(after_pct, 1),
            "delta": round(after_pct - before_pct, 1),
        })
    mastery_changes.sort(key=lambda x: abs(x["delta"]), reverse=True)

    median_cache: dict = {}
    errors = []
    error_distribution = {t: 0 for t in ERROR_TYPES}
    for e in events:
        if e.part_id not in median_cache:
            median_cache[e.part_id] = get_personal_median_time(db, user_id, e.part_id, attempt_id)
        median_time = median_cache[e.part_id]
        mastery_before = mastery_before_by_dim.get(("part", e.part_id))

        error_type = classify_error(e.is_correct, e.time_spent_seconds, median_time, mastery_before)
        if error_type is None:
            continue
        error_distribution[error_type] += 1

        if error_type == "guess_careless":
            reason = f"Trả lời trong {e.time_spent_seconds}s (< 50% thời gian trung vị của bạn ở Part {e.part_id}: {median_time:.0f}s)"
        elif error_type == "knowledge_gap":
            reason = f"Sai, năng lực Part {e.part_id} trước bài chỉ {mastery_before:.0f}%" if mastery_before is not None else f"Sai và mất {e.time_spent_seconds}s (> 150% trung vị {median_time:.0f}s)"
        elif error_type == "slip":
            reason = "Sai dù tốc độ và năng lực bình thường — có thể do lỡ tay/đọc nhầm."
        else:  # slow_correct
            reason = f"Trả lời đúng nhưng mất {e.time_spent_seconds}s (> 150% trung vị {median_time:.0f}s)"

        errors.append({
            "question_id": str(e.question_id),
            "part_id": e.part_id,
            "grammar_topic_ids": e.grammar_topic_ids or [],
            "is_correct": e.is_correct,
            "time_spent_seconds": e.time_spent_seconds,
            "error_type": error_type,
            "reason": reason,
        })

    recurring = []
    for tid in by_topic_map.keys():
        wrong = wrong_in_last_n(db, user_id, "grammar_topic", tid)
        if wrong >= 3:
            recurring.append({"dimension_id": tid, "name": topic_names.get(tid, f"Topic {tid}"), "wrong_in_last_10": wrong})

    submitted_at = events[0].submitted_at if events else processed.processed_at

    # Làm lại đề đo: câu đã gặp ở lượt trước không vào năng lực (aggregates.repeated_exam_items);
    # so số câu đúng của chính các câu đó giữa lần đầu và lượt này.
    retake = None
    try:
        repeated = repeated_exam_items(db, user_id, [e.question_id for e in events], submitted_at) if events else set()
    except ContentUnavailable as e:  # chỉ mất phần so sánh làm lại đề đo, báo cáo vẫn trả
        logger.warning("Báo cáo bài %s: không biết câu kho đề (%s)", attempt_id, e)
        repeated = set()
    if repeated:
        first = (
            db.query(AnswerEvent.question_id, AnswerEvent.is_correct)
            .filter(AnswerEvent.user_id == user_id, AnswerEvent.question_id.in_(repeated))
            .order_by(AnswerEvent.question_id, AnswerEvent.submitted_at.asc())
            .distinct(AnswerEvent.question_id)
            .all()
        )
        correct_first = sum(1 for _, ok in first if ok)
        correct_now = sum(1 for e in events if e.question_id in repeated and e.is_correct)
        retake = {
            "repeated_questions": len(repeated),
            "correct_first": correct_first,
            "correct_now": correct_now,
            "delta": correct_now - correct_first,
        }

    return {
        "status": "ready",
        "attempt_id": str(attempt_id),
        "submitted_at": _iso_z(submitted_at),
        "summary": {
            "total": total,
            "correct": correct,
            "accuracy": round((correct / total * 100) if total else 0.0, 1),
            "avg_time_seconds": round(avg_time, 1),
        },
        "by_part": by_part,
        "by_grammar_topic": by_grammar_topic,
        "mastery_changes": mastery_changes,
        "errors": errors,
        "error_distribution": error_distribution,
        "recurring": recurring,
        "retake": retake,
    }


# ---------------------------------------------------------------------------
# 5. GET /me/error-profile
# ---------------------------------------------------------------------------
@router.get("/error-profile")
def get_error_profile(
    days: int = Query(30, ge=1, le=3650),
    user_id: uuid.UUID = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    cutoff = datetime.utcnow() - timedelta(days=days)
    events = (
        db.query(AnswerEvent)
        .filter(AnswerEvent.user_id == user_id, AnswerEvent.submitted_at >= cutoff)
        .order_by(AnswerEvent.submitted_at.asc())
        .all()
    )

    error_distribution = {t: 0 for t in ERROR_TYPES}
    by_part_counts: dict[int, dict] = {}
    median_cache: dict = {}
    total_errors = 0

    for e in events:
        if e.part_id not in median_cache:
            median_cache[e.part_id] = get_personal_median_time(db, user_id, e.part_id)
        median_time = median_cache[e.part_id]
        mastery_before = latest_mastery_pct_before(db, user_id, "part", e.part_id, e.submitted_at)

        error_type = classify_error(e.is_correct, e.time_spent_seconds, median_time, mastery_before)
        if error_type is None:
            continue
        total_errors += 1
        error_distribution[error_type] += 1
        bp = by_part_counts.setdefault(e.part_id, {t: 0 for t in ERROR_TYPES})
        bp[error_type] += 1

    distribution = (
        {t: round(error_distribution[t] / total_errors, 2) for t in ERROR_TYPES}
        if total_errors > 0
        else {t: 0 for t in ERROR_TYPES}
    )
    by_part = [
        {"dimension_id": pid, "name": part_name(pid), **counts}
        for pid, counts in sorted(by_part_counts.items())
    ]

    all_topic_ids = {
        tid
        for (arr,) in db.query(AnswerEvent.grammar_topic_ids).filter(AnswerEvent.user_id == user_id).all()
        for tid in (arr or [])
    }
    topic_names = get_grammar_topic_names(list(all_topic_ids))
    recurring = []
    for tid in all_topic_ids:
        wrong = wrong_in_last_n(db, user_id, "grammar_topic", tid)
        if wrong >= 3:
            recurring.append({"dimension_id": tid, "name": topic_names.get(tid, f"Topic {tid}"), "wrong_in_last_10": wrong})

    return {
        "days": days,
        "total_errors": total_errors,
        "distribution": distribution,
        "by_part": by_part,
        "recurring": recurring,
    }


# ---------------------------------------------------------------------------
# 6. GET /me/next-actions
# ---------------------------------------------------------------------------
MAX_NEXT_ACTIONS = 3
# Dạng câu Nghe: ít câu trả lời thì SE cao nên dễ lên đầu dù chưa đủ bằng chứng → cần tối thiểu ngần này câu
MIN_FORMAT_ANSWERS = 5
# Bài luyện theo dạng câu Part 3/4 lấy trọn nhóm 3 câu (content-svc generate-targeted format) → 3 đoạn hội thoại /
# bài nói; dạng câu Part 1/2 là câu lẻ → tối đa 10 câu như các chiều khác
FORMAT_PRACTICE_QUESTIONS = 9


def _weaker_skill(rows: list, user_id: uuid.UUID, db: Session) -> Optional[str]:
    """Kỹ năng yếu hơn: điểm dự đoán Nghe / Đọc (cùng hàm /me/prediction); chưa đủ dữ liệu dự đoán thì so
    mastery trung bình các Part của mỗi kỹ năng. Không so được → None."""
    pred = get_prediction(target=None, user_id=user_id, db=db)
    if pred.get("listening") and pred.get("reading"):
        return "listening" if pred["listening"]["point"] < pred["reading"]["point"] else "reading"
    avg = {}
    for skill, parts in (("listening", LISTENING_PARTS), ("reading", READING_PARTS)):
        vals = [
            mastery.mastery_pct(float(r.theta), compute_mean_b(db, "part", r.dimension_id))
            for r in rows
            if r.dimension_type == "part" and r.dimension_id in parts
        ]
        if vals:
            avg[skill] = sum(vals) / len(vals)
    return min(avg, key=avg.get) if len(avg) == 2 else None


def _balance_by_skill(candidates: list[dict], weaker: Optional[str], k: int) -> list[dict]:
    """Chọn k action, cân bằng Nghe / Đọc. Xếp thuần theo priority thì Đọc luôn thắng: Đọc có thêm ~10 chủ đề ngữ
    pháp, mỗi chủ đề ít câu nên SE cao (+0.3·SE), còn mỗi Part nghe gom nhiều câu nên SE thấp → Part nghe xếp hạng
    6–17, lộ trình không bao giờ có chặng nghe (kiểm tra 05/10).
    1. Mỗi kỹ năng còn yếu (action tốt nhất < ngưỡng điểm mạnh) có ít nhất 1 action — kỹ năng yếu hơn trước.
    2. Chỗ còn lại: ưu tiên action còn yếu của kỹ năng yếu hơn, rồi theo priority.
    Kết quả xếp lại theo priority để rank vẫn là "nên làm trước"."""
    strong = STRENGTH_RULE["min_mastery_pct"]
    order = [weaker, "reading" if weaker == "listening" else "listening"] if weaker else ["listening", "reading"]
    picked: list[dict] = []
    for skill in order:
        best = next((c for c in candidates if c["action"]["skill"] == skill), None)
        if best and best["action"]["mastery_pct"] < strong and len(picked) < k:
            picked.append(best)
    rest = [c for c in candidates if c not in picked]
    rest.sort(key=lambda c: not (c["action"]["skill"] == weaker and c["action"]["mastery_pct"] < strong))
    picked += rest[: k - len(picked)]
    picked.sort(key=lambda c: (-c["priority"], -c["w_part"], c["action"]["dimension_id"]))
    return picked

@router.get("/next-actions")
def get_next_actions(
    user_id: uuid.UUID = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(SkillMastery)
        .filter(
            SkillMastery.user_id == user_id,
            SkillMastery.n_answers > 0,
        )
        .all()
    )
    topic_rows = [r for r in rows if r.dimension_type == "grammar_topic"]
    topic_names = get_grammar_topic_names([r.dimension_id for r in topic_rows])
    format_names = get_format_names([r.dimension_id for r in rows if r.dimension_type == LISTENING_FORMAT])

    candidates = []
    for r in rows:
        theta = float(r.theta)
        se = float(r.se) if r.se is not None else 1.0
        mean_b = compute_mean_b(db, r.dimension_type, r.dimension_id)
        pct = mastery.mastery_pct(theta, mean_b)

        if r.dimension_type == "part":
            w_part = PART_QUESTION_COUNTS.get(r.dimension_id, 20) / 100.0
            part_id_for_action = r.dimension_id
        elif r.dimension_type == LISTENING_FORMAT:
            if r.n_answers < MIN_FORMAT_ANSWERS:
                continue
            # Dạng câu Nghe: trọng số theo Part có nhiều câu của dạng này nhất (Part 3 + 4 dùng chung dạng câu)
            part_id_for_action = dominant_listening_part(db, r.dimension_id)
            w_part = PART_QUESTION_COUNTS.get(part_id_for_action, 20) / 100.0
        else:
            dominant_part = dominant_part_for_topic(db, r.dimension_id) or 5
            w_part = PART_QUESTION_COUNTS.get(dominant_part, 20) / 100.0
            part_id_for_action = dominant_part

        # Ngân hàng câu hỏi có thể không đủ câu cho chủ đề này (vd. "So sánh" chỉ có 1 câu) —
        # bỏ qua để không gợi ý luyện một chủ đề gần như không luyện được.
        n_available = available_question_count(r.dimension_type, r.dimension_id)
        if n_available is not None and n_available < MIN_QUESTIONS_FOR_RECOMMENDATION:
            continue

        recurring_flag = 1 if wrong_in_last_n(db, user_id, r.dimension_type, r.dimension_id) >= 3 else 0
        practiced_24h_flag = 1 if practiced_in_last_hours(db, user_id, r.dimension_type, r.dimension_id) else 0

        priority = (
            (1 - pct / 100) * w_part
            + 0.3 * min(se, 1.0)
            + 0.2 * recurring_flag
            - 0.15 * practiced_24h_flag
        )

        target_b = max(mastery.THETA_MIN, min(mastery.THETA_MAX, theta - 0.85))
        difficulty = "easy" if target_b <= -0.5 else ("hard" if target_b > 0.5 else "medium")

        name = _dimension_name(r.dimension_type, r.dimension_id, topic_names, format_names)
        reasons = [f"Đúng {round(pct)}% ({r.n_answers} câu)"]
        if recurring_flag:
            reasons.append(f"Sai lặp lại {wrong_in_last_n(db, user_id, r.dimension_type, r.dimension_id)} lần trong 10 câu gần nhất")

        candidates.append({
            "priority": priority,
            "w_part": w_part,
            "action": {
                "type": "targeted_practice",
                "dimension_type": r.dimension_type,
                "dimension_id": r.dimension_id,
                "name": name,
                "part_id": part_id_for_action,
                "skill": "listening" if part_id_for_action in LISTENING_PARTS else "reading",
                "mastery_pct": round(pct, 1),
                "priority": round(priority, 2),
                "reasons": reasons,
                "suggested": {
                    "n_questions": FORMAT_PRACTICE_QUESTIONS
                    if r.dimension_type == LISTENING_FORMAT and part_id_for_action in GROUPED_LISTENING_PARTS
                    else min(10, n_available if n_available is not None else 10),
                    "difficulty": difficulty, "target_b": round(target_b, 2),
                },
            },
        })

    candidates.sort(key=lambda c: (-c["priority"], -c["w_part"], c["action"]["dimension_id"]))
    top3 = _balance_by_skill(candidates, _weaker_skill(rows, user_id, db), MAX_NEXT_ACTIONS)
    for i, c in enumerate(top3, start=1):
        c["action"]["rank"] = i

    return {
        "actions": [c["action"] for c in top3],
        "generated_at": _iso_z(datetime.utcnow()),
    }
