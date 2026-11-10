"""Quy đổi raw score -> scaled score (5–495 / kỹ năng), dùng cho dự đoán điểm và E1.

Đây là công thức chung của cả hệ thống `raw × 4,95` làm tròn bội 5, giống hệt
practice-svc `src/modules/scoring/score-formula.ts` (điểm chấm bài; bảng score_conversion_tables
khi seed cũng sinh từ công thức đó). analytics-svc không đọc bảng của practice_svc (ranh giới
service), nên hai bên giữ cùng một công thức: đổi một bên thì đổi bên kia và chạy lại E1.
tests/test_score_conversion_parity.py kiểm hai bên cho cùng kết quả với mọi raw nguyên 0–100.
`raw` ở đây có thể lẻ (số câu đúng kỳ vọng của dự đoán)."""


def raw_to_scaled(raw: float) -> int:
    if raw <= 0:
        return 5
    scaled = round(raw * 4.95)
    if scaled > 495:
        return 495
    if scaled % 5 != 0:
        scaled = round(scaled / 5) * 5
    return max(5, min(495, scaled))
