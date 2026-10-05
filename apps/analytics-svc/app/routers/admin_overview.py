"""
C10. GET /admin/overview — số liệu học viên cho trang Tổng quan admin (docs/api-contracts/admin-overview.md).

Thay cho /users/platform/summary (đọc bảng cũ: đếm trùng lượt, đếm lần ghi dự đoán thay vì bài nộp).
Mọi con số tính từ answer_events và skill_mastery bằng đúng các hàm của /me/*, nên khớp với số
học viên thấy ở trang Năng lực.
"""
from collections import defaultdict
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.core.database import get_db
from app.models.mastery import AnswerEvent, SkillMastery
from app.routers import me
from app.services import mastery
from app.services.aggregates import compute_mean_b, get_grammar_topic_names
from app.services.toeic_format import part_name

router = APIRouter()

ACTIVE_DAYS = 7
DAILY_DAYS = 14  # mặc định của `days`
SCORE_BIN = 100  # độ rộng mỗi cột phân bố điểm dự đoán
# submitted_at lưu giờ UTC; ngày trên biểu đồ tính theo giờ Việt Nam (UTC+7, không đổi giờ mùa hè)
LOCAL_OFFSET = timedelta(hours=7)
MAX_TOPICS = 5
MIN_TOPIC_ANSWERS = 20  # chủ đề quá ít câu trả lời thì % trung bình chưa đáng tin


def require_admin(payload: dict = Depends(get_current_user)) -> dict:
    if "admin" not in (payload.get("roles") or []):
        raise HTTPException(status_code=403, detail="Chỉ admin mới được xem số liệu toàn nền tảng")
    return payload


@router.get("/admin/overview")
def admin_overview(
    topics: str = Query("weakest", pattern="^(weakest|all)$"),
    days: int = Query(DAILY_DAYS, ge=7, le=90),
    db: Session = Depends(get_db),
    _: dict = Depends(require_admin),
):
    """`topics=weakest` (mặc định, trang Tổng quan): tối đa 5 chủ đề yếu nhất có ≥ 20 câu trả lời.
    `topics=all` (trang Kho luyện tập): mọi chủ đề có câu trả lời; bên dùng tự xem `n_answers` để biết độ tin cậy.
    `days` (7–90, mặc định 14): độ dài `daily`, `by_mode` và kỳ so sánh `period` (kỳ này / kỳ trước cùng độ dài).
    Kỳ = `days` ngày lịch giờ Việt Nam tính cả hôm nay, đúng các ngày trong `daily`, nên tổng và biểu đồ khớp nhau."""
    now = datetime.utcnow()
    since = now - timedelta(days=ACTIVE_DAYS)

    learners = db.query(func.count(func.distinct(AnswerEvent.user_id))).scalar() or 0
    attempts_total = db.query(func.count(func.distinct(AnswerEvent.attempt_id))).scalar() or 0
    answers_total = db.query(func.count(AnswerEvent.id)).scalar() or 0
    last_7d = _window(db, since)

    # Kỳ đang xem: `days` ngày lịch (giờ VN) tới hôm nay, từ 0h ngày đầu quy ra UTC; kỳ trước: `days` ngày ngay trước đó
    today = (now + LOCAL_OFFSET).date()
    start = today - timedelta(days=days - 1)
    period_start = datetime.combine(start, datetime.min.time()) - LOCAL_OFFSET
    prev_start = period_start - timedelta(days=days)
    current = _window(db, period_start)
    previous = _window(db, prev_start, period_start)
    first_answer = (
        db.query(AnswerEvent.user_id, func.min(AnswerEvent.submitted_at).label("first_at"))
        .group_by(AnswerEvent.user_id)
        .subquery()
    )

    def new_learners(start: datetime, end: datetime | None = None) -> int:
        return (
            db.query(func.count())
            .select_from(first_answer)
            .filter(first_answer.c.first_at >= start, *([first_answer.c.first_at < end] if end else []))
            .scalar()
            or 0
        )

    # Theo ngày giờ VN (đủ `days` ngày, kể cả ngày không có bài) cho biểu đồ hoạt động ở Tổng quan
    local_day = func.date(AnswerEvent.submitted_at + LOCAL_OFFSET)
    by_day = {
        d: (attempts, users, answers, correct)
        for d, attempts, users, answers, correct in db.query(
            local_day,
            func.count(func.distinct(AnswerEvent.attempt_id)),
            func.count(func.distinct(AnswerEvent.user_id)),
            func.count(AnswerEvent.id),
            func.count(AnswerEvent.id).filter(AnswerEvent.is_correct.is_(True)),
        )
        .filter(AnswerEvent.submitted_at >= period_start)
        .group_by(local_day)
        .all()
    }
    daily = []
    for i in range(days):
        d = start + timedelta(days=i)
        attempts, users, answers, correct = by_day.get(d, (0, 0, 0, 0))
        daily.append({"date": d.isoformat(), "attempts": attempts, "learners": users, "answers": answers,
                      "accuracy_pct": _pct(correct, answers)})

    by_mode = [
        {"mode": mode or "unknown", "attempts": n}
        for mode, n in db.query(AnswerEvent.mode, func.count(func.distinct(AnswerEvent.attempt_id)))
        .filter(AnswerEvent.submitted_at >= period_start)
        .group_by(AnswerEvent.mode)
        .order_by(func.count(func.distinct(AnswerEvent.attempt_id)).desc())
        .all()
    ]

    # Mastery trung bình theo chiều: mỗi user một giá trị (cùng công thức /me/mastery), rồi lấy trung bình
    mean_b: dict[tuple[str, int], float] = {}
    pcts: dict[tuple[str, int], list[float]] = defaultdict(list)
    answers: dict[tuple[str, int], int] = defaultdict(int)
    for r in db.query(SkillMastery).filter(SkillMastery.n_answers > 0).all():
        key = (r.dimension_type, r.dimension_id)
        if key not in mean_b:
            mean_b[key] = compute_mean_b(db, r.dimension_type, r.dimension_id)
        pcts[key].append(mastery.mastery_pct(float(r.theta), mean_b[key]))
        answers[key] += r.n_answers

    def rows(dim_type: str) -> list[dict]:
        out = []
        for (t, dim_id), values in pcts.items():
            if t != dim_type:
                continue
            out.append({"id": dim_id, "avg_mastery_pct": round(sum(values) / len(values), 1),
                        "learners": len(values), "n_answers": answers[(t, dim_id)]})
        return sorted(out, key=lambda d: d["avg_mastery_pct"])

    parts = [
        {"part_id": d["id"], "name": part_name(d["id"]),
         **{k: d[k] for k in ("avg_mastery_pct", "learners", "n_answers")}}
        for d in rows("part")
    ]

    topic_rows = rows("grammar_topic")
    if topics == "weakest":
        topic_rows = [d for d in topic_rows if d["n_answers"] >= MIN_TOPIC_ANSWERS][:MAX_TOPICS]
    names = get_grammar_topic_names([d["id"] for d in topic_rows])
    grammar_topics = [
        {"topic_id": d["id"], "name": names.get(d["id"], f"Topic {d['id']}"),
         **{k: d[k] for k in ("avg_mastery_pct", "learners", "n_answers")}}
        for d in topic_rows
    ]

    # Điểm dự đoán trung bình: đúng hàm /me/prediction cho từng học viên, chỉ tính người có điểm tổng
    totals, listening, reading = [], [], []
    for (user_id,) in db.query(AnswerEvent.user_id).distinct():
        pred = me.get_prediction(target=None, user_id=user_id, db=db)
        if pred["total"]:
            totals.append(pred["total"]["point"])
        if pred["listening"]:
            listening.append(pred["listening"]["point"])
        if pred["reading"]:
            reading.append(pred["reading"]["point"])
    distribution = [
        {"from": lo, "to": lo + SCORE_BIN - 5, "learners": sum(1 for t in totals if lo <= t < lo + SCORE_BIN)}
        for lo in range(0, 1000, SCORE_BIN)
    ]

    return {
        "learners": learners,
        "active_7d": last_7d["active"],
        "attempts_total": attempts_total,
        "attempts_7d": last_7d["attempts"],
        "answers_total": answers_total,
        "daily": daily,
        "period": {
            "days": days,
            **current,
            "new_learners": new_learners(period_start),
            "previous": {
                **previous,
                "new_learners": new_learners(prev_start, period_start),
            },
        },
        "by_mode": by_mode,
        "prediction": {
            "avg_total": _avg(totals),
            "n_learners": len(totals),
            "avg_listening": _avg(listening),
            "avg_reading": _avg(reading),
            "distribution": distribution,
        },
        "parts": parts,
        "grammar_topics": grammar_topics,
        "generated_at": me._iso_z(datetime.utcnow()),
    }


def _pct(part: int, whole: int) -> float | None:
    return round(part * 100 / whole, 1) if whole else None


def _avg(values: list[float]) -> int | None:
    return round(sum(values) / len(values)) if values else None


def _window(db: Session, start: datetime, end: datetime | None = None) -> dict:
    """Số học viên hoạt động, bài nộp, câu trả lời và tỉ lệ đúng trong [start, end); không có end là tới nay."""
    active, attempts, answers, correct = (
        db.query(
            func.count(func.distinct(AnswerEvent.user_id)),
            func.count(func.distinct(AnswerEvent.attempt_id)),
            func.count(AnswerEvent.id),
            func.count(AnswerEvent.id).filter(AnswerEvent.is_correct.is_(True)),
        )
        .filter(AnswerEvent.submitted_at >= start, *([AnswerEvent.submitted_at < end] if end else []))
        .one()
    )
    return {"active": active or 0, "attempts": attempts or 0, "answers": answers or 0,
            "accuracy_pct": _pct(correct or 0, answers or 0)}
