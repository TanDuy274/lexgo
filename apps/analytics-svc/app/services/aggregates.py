"""Helper dùng chung giữa consumer và routers/me.py — chỉ query trong schema analytics_svc,
không đụng content_svc/practice_svc (giữ đúng ranh giới service)."""
from sqlalchemy.orm import Session
from sqlalchemy import func, select

from app.models.mastery import AnswerEvent, QuestionCalibration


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
