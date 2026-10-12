"""
Gợi ý luyện thêm sau một bài làm: tìm Part yếu rõ rệt trong chính bài vừa nộp. Hàm thuần (không đụng DB / cấu hình)
để test được; consumer `attempt_consumer` gọi rồi gửi thông báo (xem app/services/notifier.py).
"""

PART_NAMES = {
    1: "Mô tả tranh",
    2: "Hỏi – đáp",
    3: "Hội thoại",
    4: "Bài nói",
    5: "Hoàn thành câu",
    6: "Hoàn thành đoạn văn",
    7: "Đọc hiểu",
}

# Bài quá ngắn thì chưa đủ để kết luận Part nào yếu
MIN_ANSWERS = 10
# Part cần ít nhất ngần này câu trong bài mới được xét, và đúng dưới ngưỡng này mới gọi là yếu
MIN_PART_ANSWERS = 4
WEAK_BELOW = 0.6


def weakest_part(answers: list[dict]) -> dict | None:
    """Part yếu nhất của bài: {"part_id", "correct", "total"}; None nếu bài quá ngắn hoặc không Part nào yếu rõ.
    `answers` là danh sách câu trả lời trong event attempt.submitted (partId, isCorrect)."""
    per_part: dict[int, list[int]] = {}
    answered = 0
    for a in answers:
        part_id = a.get("partId")
        if part_id not in PART_NAMES:
            continue
        answered += 1
        stat = per_part.setdefault(part_id, [0, 0])
        stat[1] += 1
        if a.get("isCorrect"):
            stat[0] += 1
    if answered < MIN_ANSWERS:
        return None
    weak = [(c / t, -t, p, c, t) for p, (c, t) in per_part.items() if t >= MIN_PART_ANSWERS and c / t < WEAK_BELOW]
    if not weak:
        return None
    _, _, part_id, correct, total = min(weak)  # đúng ít nhất; bằng nhau thì Part nhiều câu hơn
    return {"part_id": part_id, "correct": correct, "total": total}
