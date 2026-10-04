"""Helper dùng chung giữa consumer và routers/me.py — chỉ query trong schema analytics_svc,
không đụng content_svc/practice_svc (giữ đúng ranh giới service)."""
from datetime import datetime, timedelta
from typing import Optional

from sqlalchemy.orm import Session
from sqlalchemy import func, select, text

from app.models.mastery import AnswerEvent, QuestionCalibration, SkillMasteryHistory


def compute_mean_b(db: Session, dimension_type: str, dimension_id: int) -> float:
    """Độ khó trung bình (b) của các câu hỏi đã từng xuất hiện trong 1 chiều năng lực
    (part hoặc grammar_topic), dùng làm mốc so sánh cho mastery_pct. 0.0 nếu chưa có
    dữ liệu (chưa ai trả lời câu nào thuộc chiều này)."""
    question_ids_query = select(AnswerEvent.question_id).distinct()
    if dimension_type == "part":
        question_ids_query = question_ids_query.where(
            AnswerEvent.part_id == dimension_id
        )
    else:
        question_ids_query = question_ids_query.where(
            AnswerEvent.grammar_topic_ids.any(dimension_id)
        )

    mean_b = db.query(func.avg(QuestionCalibration.b)).filter(
        QuestionCalibration.question_id.in_(question_ids_query)
    ).scalar()

    return float(mean_b) if mean_b is not None else 0.0


def question_b_values(db: Session, dimension_type: str, dimension_id: int) -> list[float]:
    """Độ khó (b) của từng câu hỏi đã xuất hiện trong 1 chiều năng lực — cùng tập câu với
    compute_mean_b, dùng để tính điểm kỳ vọng = trung bình p qua các câu (app/services/prediction.py)."""
    question_ids_query = select(AnswerEvent.question_id).distinct()
    if dimension_type == "part":
        question_ids_query = question_ids_query.where(AnswerEvent.part_id == dimension_id)
    else:
        question_ids_query = question_ids_query.where(
            AnswerEvent.grammar_topic_ids.any(dimension_id)
        )
    rows = db.query(QuestionCalibration.b).filter(
        QuestionCalibration.question_id.in_(question_ids_query)
    ).all()
    return [float(b) for (b,) in rows]


def compute_trend_7d(
    db: Session,
    user_id,
    dimension_type: str,
    dimension_id: int,
    current_pct: float,
) -> Optional[float]:
    """mastery_pct hiện tại trừ mastery_pct 7 ngày trước. None nếu chưa có snapshot nào
    cũ hơn 7 ngày (chưa đủ dữ liệu để so sánh)."""
    cutoff = datetime.utcnow() - timedelta(days=7)
    row = (
        db.query(SkillMasteryHistory)
        .filter(
            SkillMasteryHistory.user_id == user_id,
            SkillMasteryHistory.dimension_type == dimension_type,
            SkillMasteryHistory.dimension_id == dimension_id,
            SkillMasteryHistory.snapshot_at <= cutoff,
        )
        .order_by(SkillMasteryHistory.snapshot_at.desc())
        .first()
    )
    if row is None:
        return None
    return round(current_pct - float(row.mastery_pct), 1)


def latest_mastery_pct_before(
    db: Session,
    user_id,
    dimension_type: str,
    dimension_id: int,
    before_time: datetime,
) -> Optional[float]:
    """mastery_pct của 1 chiều năng lực NGAY TRƯỚC 1 thời điểm cho trước — dùng làm
    baseline "trước bài" khi chấm lỗi hồi cứu (error-profile không gắn với 1 attempt cụ
    thể như report). None nếu chưa từng có snapshot nào trước đó (mặc định coi là trung
    tính, không rơi vào nhánh "mastery < 50%")."""
    row = (
        db.query(SkillMasteryHistory)
        .filter(
            SkillMasteryHistory.user_id == user_id,
            SkillMasteryHistory.dimension_type == dimension_type,
            SkillMasteryHistory.dimension_id == dimension_id,
            SkillMasteryHistory.snapshot_at < before_time,
        )
        .order_by(SkillMasteryHistory.snapshot_at.desc())
        .first()
    )
    return float(row.mastery_pct) if row else None


def wrong_in_last_n(
    db: Session, user_id, dimension_type: str, dimension_id: int, n: int = 10
) -> int:
    """Số câu sai trong N câu gần nhất (theo submitted_at) thuộc 1 chiều năng lực — dùng
    phát hiện "lỗi lặp lại" (recurring) ở report/error-profile/next-actions."""
    query = db.query(AnswerEvent.is_correct).filter(AnswerEvent.user_id == user_id)
    if dimension_type == "part":
        query = query.filter(AnswerEvent.part_id == dimension_id)
    else:
        query = query.filter(AnswerEvent.grammar_topic_ids.any(dimension_id))
    rows = query.order_by(AnswerEvent.submitted_at.desc()).limit(n).all()
    return sum(1 for (is_correct,) in rows if not is_correct)


def practiced_in_last_hours(
    db: Session, user_id, dimension_type: str, dimension_id: int, hours: int = 24
) -> bool:
    cutoff = datetime.utcnow() - timedelta(hours=hours)
    query = db.query(AnswerEvent.id).filter(
        AnswerEvent.user_id == user_id, AnswerEvent.submitted_at >= cutoff
    )
    if dimension_type == "part":
        query = query.filter(AnswerEvent.part_id == dimension_id)
    else:
        query = query.filter(AnswerEvent.grammar_topic_ids.any(dimension_id))
    return db.query(query.exists()).scalar()


def dominant_part_for_topic(db: Session, dimension_id: int) -> Optional[int]:
    """Part xuất hiện nhiều nhất trong các answer_events có gắn topic này — dùng để chọn
    trọng số w_part cho 1 chiều grammar_topic ở /me/next-actions (topic không có "Part"
    cố định, vì cùng 1 chủ đề ngữ pháp có thể xuất hiện ở nhiều Part)."""
    row = (
        db.query(AnswerEvent.part_id, func.count().label("cnt"))
        .filter(AnswerEvent.grammar_topic_ids.any(dimension_id))
        .group_by(AnswerEvent.part_id)
        .order_by(text("cnt DESC"))
        .first()
    )
    return row[0] if row else None


MIN_QUESTIONS_FOR_RECOMMENDATION = 3


# Kho luyện — khớp content-svc `tests/question-pool.ts` + `TestsService.generateTargeted`:
# câu `pool = 'practice'` đã duyệt; câu thuộc đoạn văn chỉ tính khi cả nhóm đã duyệt.
_PRACTICE_POOL_SQL = (
    "q.pool = 'practice' AND q.review_status = 'approved' AND q.deleted_at IS NULL "
    "AND (q.passage_id IS NULL OR NOT EXISTS (SELECT 1 FROM content_svc.questions o "
    "WHERE o.passage_id = q.passage_id AND o.deleted_at IS NULL AND o.review_status <> 'approved'))"
)


def available_question_count(db: Session, dimension_type: str, dimension_id: int) -> int:
    """Số câu trong kho luyện của content_svc cho 1 chiều năng lực — dùng ở next-actions để không gợi ý
    luyện một chủ đề mà kho luyện không đủ câu (vd. chủ đề "So sánh" chỉ có 1 câu, gợi ý "Luyện 10 câu"
    sẽ sai). Chủ đề ngữ pháp chỉ đếm câu lẻ (Part 5), vì bài luyện chủ đề không lấy câu trong đoạn văn."""
    if dimension_type == "part":
        count = db.execute(
            text(f"SELECT count(*) FROM content_svc.questions q WHERE q.part_id = :dim_id AND {_PRACTICE_POOL_SQL}"),
            {"dim_id": dimension_id},
        ).scalar()
    else:
        count = db.execute(
            text(
                "SELECT count(*) FROM content_svc.questions q "
                "WHERE q.passage_id IS NULL AND EXISTS (SELECT 1 FROM content_svc.question_grammar_topics g "
                f"WHERE g.question_id = q.id AND g.topic_id = :dim_id) AND {_PRACTICE_POOL_SQL}"
            ),
            {"dim_id": dimension_id},
        ).scalar()
    return int(count or 0)


def get_grammar_topic_names(db: Session, topic_ids: list[int]) -> dict[int, str]:
    """Tra tên chủ đề ngữ pháp từ content_svc — chỉ đọc để hiển thị (display-name join),
    không phải FK, giống pattern đã dùng ở routers/analytics.py."""
    if not topic_ids:
        return {}
    ids_str = ",".join(str(int(i)) for i in set(topic_ids))
    rows = db.execute(
        text(f"SELECT id, name FROM content_svc.grammar_topics WHERE id IN ({ids_str})")
    ).fetchall()
    return {row[0]: row[1] for row in rows}


# ─── Chỉ tính lần đầu gặp câu đề đo ─────────────────────────────────────────────────────────────
# Làm lại đề đo (Full test / Mini Nghe+Đọc) thì câu đã gặp, có khi đã học đúng từ vựng của đề → điểm lần sau
# bị thổi lên. Câu kho đề (`content_svc.questions.pool = 'exam'`) chỉ nằm trong đề đo, nên "câu kho đề học viên
# đã trả lời ở lượt trước" = phần làm lại của đề đo. Phần đó vẫn lưu answer_events (lịch sử, phân loại lỗi) nhưng
# không cập nhật θ / độ khó câu và không vào dự đoán điểm. Consumer và POST /admin/recompute dùng cùng quy tắc.

def exam_pool_ids(db: Session, question_ids) -> set:
    """Câu thuộc kho đề trong `question_ids` (theo kho hiện tại của content-svc)."""
    ids = list({str(q) for q in question_ids})
    if not ids:
        return set()
    rows = db.execute(
        text("SELECT id FROM content_svc.questions WHERE id = ANY(CAST(:ids AS uuid[])) AND pool = 'exam'"),
        {"ids": ids},
    ).fetchall()
    return {row[0] for row in rows}


def repeated_exam_items(db: Session, user_id, question_ids, before: datetime) -> set:
    """Câu kho đề trong `question_ids` mà user đã trả lời ở một lượt nộp trước thời điểm `before`."""
    exam = exam_pool_ids(db, question_ids)
    if not exam:
        return set()
    rows = (
        db.query(AnswerEvent.question_id)
        .filter(
            AnswerEvent.user_id == user_id,
            AnswerEvent.question_id.in_(exam),
            AnswerEvent.submitted_at < before,
        )
        .distinct()
        .all()
    )
    return {row[0] for row in rows}
