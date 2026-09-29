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
DAILY_DAYS = 14
MAX_TOPICS = 5
MIN_TOPIC_ANSWERS = 20  # chủ đề quá ít câu trả lời thì % trung bình chưa đáng tin


def require_admin(payload: dict = Depends(get_current_user)) -> dict:
    if "admin" not in (payload.get("roles") or []):
        raise HTTPException(status_code=403, detail="Chỉ admin mới được xem số liệu toàn nền tảng")
    return payload


@router.get("/admin/overview")
def admin_overview(
    topics: str = Query("weakest", pattern="^(weakest|all)$"),
    db: Session = Depends(get_db),
    _: dict = Depends(require_admin),
):
    """`topics=weakest` (mặc định, trang Tổng quan): tối đa 5 chủ đề yếu nhất có ≥ 20 câu trả lời.
    `topics=all` (trang Kho luyện tập): mọi chủ đề có câu trả lời; bên dùng tự xem `n_answers` để biết độ tin cậy."""
    since = datetime.utcnow() - timedelta(days=ACTIVE_DAYS)

    learners = db.query(func.count(func.distinct(AnswerEvent.user_id))).scalar() or 0
    active_7d = (
        db.query(func.count(func.distinct(AnswerEvent.user_id))).filter(AnswerEvent.submitted_at >= since).scalar()
        or 0
    )
    attempts_total = db.query(func.count(func.distinct(AnswerEvent.attempt_id))).scalar() or 0
    attempts_7d = (
        db.query(func.count(func.distinct(AnswerEvent.attempt_id))).filter(AnswerEvent.submitted_at >= since).scalar()
        or 0
    )
    answers_total = db.query(func.count(AnswerEvent.id)).scalar() or 0

    # Bài nộp theo ngày (14 ngày, đủ ngày kể cả ngày không có bài) cho biểu đồ nhỏ ở Tổng quan
    today = datetime.utcnow().date()
    start = today - timedelta(days=DAILY_DAYS - 1)
    by_day = dict(
        db.query(func.date(AnswerEvent.submitted_at), func.count(func.distinct(AnswerEvent.attempt_id)))
        .filter(AnswerEvent.submitted_at >= datetime.combine(start, datetime.min.time()))
        .group_by(func.date(AnswerEvent.submitted_at))
        .all()
    )
    daily = [
        {"date": (start + timedelta(days=i)).isoformat(), "attempts": by_day.get(start + timedelta(days=i), 0)}
        for i in range(DAILY_DAYS)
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
    names = get_grammar_topic_names(db, [d["id"] for d in topic_rows])
    grammar_topics = [
        {"topic_id": d["id"], "name": names.get(d["id"], f"Topic {d['id']}"),
         **{k: d[k] for k in ("avg_mastery_pct", "learners", "n_answers")}}
        for d in topic_rows
    ]

    # Điểm dự đoán trung bình: đúng hàm /me/prediction cho từng học viên, chỉ tính người có điểm tổng
    totals = []
    for (user_id,) in db.query(AnswerEvent.user_id).distinct():
        total = me.get_prediction(target=None, user_id=user_id, db=db)["total"]
        if total:
            totals.append(total["point"])

    return {
        "learners": learners,
        "active_7d": active_7d,
        "attempts_total": attempts_total,
        "attempts_7d": attempts_7d,
        "answers_total": answers_total,
        "daily": daily,
        "prediction": {
            "avg_total": round(sum(totals) / len(totals)) if totals else None,
            "n_learners": len(totals),
        },
        "parts": parts,
        "grammar_topics": grammar_topics,
        "generated_at": me._iso_z(datetime.utcnow()),
    }
