"""Helper dùng chung giữa consumer và routers/me.py — chỉ query trong schema analytics_svc,
không đụng content_svc/practice_svc (giữ đúng ranh giới service)."""
from datetime import datetime, timedelta
from typing import Optional

from sqlalchemy.orm import Session
from sqlalchemy import and_, func, select, text

from app.models.mastery import AnswerEvent, QuestionCalibration, SkillMasteryHistory
from app.services.content_client import exam_pool_ids, grammar_topic_names, practice_pool_counts, question_format_names


# Chiều năng lực theo dạng câu cho Listening: dimension_id = question_formats.id, tính câu Part 1–4. Part 3 + 4 dùng
# chung bộ dạng câu (chi tiết, suy luận…, gộp hai Part để đủ dữ liệu); Part 1 (theo tranh) và Part 2 (theo câu hỏi)
# có bộ dạng câu riêng.
LISTENING_FORMAT = "listening_format"
LISTENING_FORMAT_PARTS = (1, 2, 3, 4)
# Part có câu hỏi theo nhóm (bài luyện theo dạng câu lấy trọn nhóm 3 câu)
GROUPED_LISTENING_PARTS = (3, 4)


def dimension_filter(dimension_type: str, dimension_id: int):
    """Điều kiện lọc answer_events thuộc 1 chiều năng lực (part / grammar_topic / listening_format)."""
    if dimension_type == "part":
        return AnswerEvent.part_id == dimension_id
    if dimension_type == LISTENING_FORMAT:
        return and_(AnswerEvent.format_ids.any(dimension_id), AnswerEvent.part_id.in_(LISTENING_FORMAT_PARTS))
    return AnswerEvent.grammar_topic_ids.any(dimension_id)


def listening_format_ids(part_id: int | None, format_ids) -> list[int]:
    """Các chiều listening_format mà 1 câu trả lời đóng góp (rỗng nếu không phải Part 1–4)."""
    return sorted(set(format_ids or [])) if part_id in LISTENING_FORMAT_PARTS else []


def compute_mean_b(db: Session, dimension_type: str, dimension_id: int) -> float:
    """Độ khó trung bình (b) của các câu hỏi đã từng xuất hiện trong 1 chiều năng lực
    (part hoặc grammar_topic), dùng làm mốc so sánh cho mastery_pct. 0.0 nếu chưa có
    dữ liệu (chưa ai trả lời câu nào thuộc chiều này)."""
    question_ids_query = select(AnswerEvent.question_id).distinct().where(
        dimension_filter(dimension_type, dimension_id)
    )

    mean_b = db.query(func.avg(QuestionCalibration.b)).filter(
        QuestionCalibration.question_id.in_(question_ids_query)
    ).scalar()

    return float(mean_b) if mean_b is not None else 0.0


def question_b_values(db: Session, dimension_type: str, dimension_id: int) -> list[float]:
    """Độ khó (b) của từng câu hỏi đã xuất hiện trong 1 chiều năng lực — cùng tập câu với
    compute_mean_b, dùng để tính điểm kỳ vọng = trung bình p qua các câu (app/services/prediction.py)."""
    question_ids_query = select(AnswerEvent.question_id).distinct().where(
        dimension_filter(dimension_type, dimension_id)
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
    query = db.query(AnswerEvent.is_correct).filter(
        AnswerEvent.user_id == user_id, dimension_filter(dimension_type, dimension_id)
    )
    rows = query.order_by(AnswerEvent.submitted_at.desc()).limit(n).all()
    return sum(1 for (is_correct,) in rows if not is_correct)


def practiced_in_last_hours(
    db: Session, user_id, dimension_type: str, dimension_id: int, hours: int = 24
) -> bool:
    cutoff = datetime.utcnow() - timedelta(hours=hours)
    query = db.query(AnswerEvent.id).filter(
        AnswerEvent.user_id == user_id,
        AnswerEvent.submitted_at >= cutoff,
        dimension_filter(dimension_type, dimension_id),
    )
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


def available_question_count(dimension_type: str, dimension_id: int) -> int | None:
    """Số câu trong kho luyện cho 1 chiều năng lực — dùng ở next-actions để không gợi ý luyện một chủ đề
    mà kho luyện không đủ câu (vd. chủ đề "So sánh" chỉ có 1 câu, gợi ý "Luyện 10 câu" sẽ sai). Chủ đề ngữ
    pháp chỉ đếm câu lẻ (Part 5). Lấy từ content-svc (cùng điều kiện với bài luyện sinh riêng);
    content-svc không trả lời → None (nơi gọi không lọc)."""
    counts = practice_pool_counts()
    if counts is None:
        return None
    key = {"part": "byPart", LISTENING_FORMAT: "byListeningFormat"}.get(dimension_type, "byGrammarTopic")
    return int((counts.get(key) or {}).get(str(dimension_id), 0))


def dominant_listening_part(db: Session, format_id: int) -> int:
    """Part (1–4) có nhiều câu trả lời nhất của 1 dạng câu Listening — chọn trọng số w_part ở next-actions."""
    row = (
        db.query(AnswerEvent.part_id, func.count().label("cnt"))
        .filter(dimension_filter(LISTENING_FORMAT, format_id))
        .group_by(AnswerEvent.part_id)
        .order_by(text("cnt DESC"))
        .first()
    )
    return row[0] if row else GROUPED_LISTENING_PARTS[0]


def get_format_names(format_ids: list[int]) -> dict[int, str]:
    """Tên hiển thị của chiều listening_format (taxonomy content-svc, nhớ 5 phút), kèm Part để phân biệt trong
    danh sách chung: "Câu hỏi Wh- (Part 2)", "Chi tiết (Part 3–4)" (dạng không riêng Part nào là dạng Part 3 + 4)."""
    return {
        fid: f"{name} (Part {part_id})" if part_id in LISTENING_FORMAT_PARTS else f"{name} (Part 3–4)"
        for fid, (name, part_id) in question_format_names(format_ids).items()
    }


def get_grammar_topic_names(topic_ids: list[int]) -> dict[int, str]:
    """Tên chủ đề ngữ pháp để hiển thị (taxonomy của content-svc, nhớ 5 phút); thiếu thì nơi gọi hiện "Topic N"."""
    return grammar_topic_names(topic_ids)


# ─── Chỉ tính lần đầu gặp câu đề đo ─────────────────────────────────────────────────────────────
# Làm lại đề đo (Full test / Mini Nghe+Đọc) thì câu đã gặp, có khi đã học đúng từ vựng của đề → điểm lần sau
# bị thổi lên. Câu kho đề (`pool = 'exam'` ở content-svc) chỉ nằm trong đề đo, nên "câu kho đề học viên
# đã trả lời ở lượt trước" = phần làm lại của đề đo. Phần đó vẫn lưu answer_events (lịch sử, phân loại lỗi) nhưng
# không cập nhật θ / độ khó câu và không vào dự đoán điểm. Consumer và POST /admin/recompute dùng cùng quy tắc.

def repeated_exam_items(db: Session, user_id, question_ids, before: datetime, exam_ids: set | None = None) -> set:
    """Câu kho đề trong `question_ids` mà user đã trả lời ở một lượt nộp trước thời điểm `before`.
    `exam_ids`: câu kho đề đã biết (event attempt.submitted mang `pool`); không có thì hỏi content-svc
    (lỗi → ContentUnavailable)."""
    exam = exam_ids if exam_ids is not None else exam_pool_ids(question_ids)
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
