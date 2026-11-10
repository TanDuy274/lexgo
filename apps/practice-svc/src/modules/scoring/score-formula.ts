/**
 * Công thức quy đổi điểm DUY NHẤT của hệ thống: số câu đúng trên thang 100 câu / kỹ năng → điểm 5–495,
 * tuyến tính `raw × 4,95`, làm tròn bội số 5. ETS không công bố bảng quy đổi, nên đây là xấp xỉ minh bạch
 * (SRS B.6, FR-14).
 *
 * analytics-svc dự đoán điểm bằng đúng công thức này (`app/services/score_conversion.py` `raw_to_scaled`,
 * cho cùng kết quả với mọi raw nguyên 0–100), nên điểm chấm, điểm dự đoán và đánh giá E1 khớp nhau.
 * Đổi công thức ở đây thì đổi cả bên analytics, rồi chạy lại E1.
 */
export function linearScaled(raw100: number): number {
  if (raw100 <= 0) return 5;
  return Math.min(495, Math.round((raw100 * 4.95) / 5) * 5);
}
