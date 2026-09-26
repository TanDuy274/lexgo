"""Weighted Moving Average trên 3 ScorePrediction gần nhất — thuật toán cũ (F0), giữ lại
để so sánh với engine mới (E1). Trích từ routers/analytics.py để dùng chung ở /me/prediction,
không viết lại logic."""
from typing import Optional


def compute_wma_total(recent_preds: list) -> Optional[int]:
    """recent_preds: list ScorePrediction, sắp mới nhất trước (predicted_at desc)."""
    if not recent_preds:
        return None
    n = len(recent_preds)
    weights = list(range(n, 0, -1))
    total_weight = sum(weights)
    wma_sum = sum(
        p.predicted_scores.get("total", 0) * w for p, w in zip(recent_preds, weights)
    )
    return int(round(wma_sum / total_weight))
