"""Hằng số định dạng bài thi TOEIC (số câu chuẩn mỗi Part) — dùng cho /me/prediction."""

PART_QUESTION_COUNTS = {1: 6, 2: 25, 3: 39, 4: 30, 5: 30, 6: 16, 7: 54}
LISTENING_PARTS = {1, 2, 3, 4}
READING_PARTS = {5, 6, 7}


def part_name(part_id: int) -> str:
    return f"Part {part_id}"
