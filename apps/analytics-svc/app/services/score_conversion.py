"""Quy đổi raw score -> scaled score. analytics-svc KHÔNG được query
practice_svc.score_conversion_tables (ranh giới service) nên dùng lại chính công thức xấp
xỉ mà practice-svc đã tự nhận là fallback (scoring.service.ts calcFallbackScaled) — 2 service
cùng thống nhất 1 công thức xấp xỉ, không cần gọi HTTP chéo."""


def raw_to_scaled(raw: float) -> int:
    if raw <= 0:
        return 5
    scaled = round(raw * 4.95)
    if scaled > 495:
        return 495
    if scaled % 5 != 0:
        scaled = round(scaled / 5) * 5
    return max(5, min(495, scaled))
