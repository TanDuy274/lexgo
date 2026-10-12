/** "vừa xong" / "5 phút trước" / "2 giờ trước" / "3 ngày trước" — nhận mốc thời gian (ms) hoặc chuỗi ISO */
export function timeAgo(ts: number | string) {
  const t = typeof ts === "number" ? ts : new Date(ts).getTime();
  const m = Math.floor((Date.now() - t) / 60000);
  if (m < 1) return "vừa xong";
  if (m < 60) return `${m} phút trước`;
  if (m < 60 * 24) return `${Math.floor(m / 60)} giờ trước`;
  return `${Math.floor(m / (60 * 24))} ngày trước`;
}
