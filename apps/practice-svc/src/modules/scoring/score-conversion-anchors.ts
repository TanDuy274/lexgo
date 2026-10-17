/**
 * Đường cong quy đổi XẤP XỈ dùng để seed score_conversion_tables (src/database/seeds/score-conversion.seed.ts),
 * tách riêng để unit test dựng đúng bảng đã seed (seed chạy ngay khi import nên không import được trong test).
 *
 * Tham khảo từ các mốc thường được dùng trong tài liệu luyện thi TOEIC phổ biến (KHÔNG phải bảng chính thức
 * của ETS — ETS không công bố công thức quy đổi chính xác). Nội suy tuyến tính giữa các mốc rồi làm tròn về
 * bội số 5. Listening và Reading dùng chung 1 đường cong (đơn giản hoá).
 */

// Mốc (raw đúng trên 100 câu) → (điểm quy đổi), nội suy tuyến tính giữa các mốc.
export const ANCHORS: [number, number][] = [
  [0, 5],
  [10, 55],
  [20, 110],
  [30, 165],
  [40, 220],
  [50, 275],
  [60, 330],
  [70, 380],
  [80, 430],
  [90, 470],
  [95, 485],
  [100, 495],
];

function roundToNearest5(x: number): number {
  return Math.round(x / 5) * 5;
}

export function scaledFor(raw: number): number {
  for (let i = 0; i < ANCHORS.length - 1; i++) {
    const [rawLo, scaledLo] = ANCHORS[i];
    const [rawHi, scaledHi] = ANCHORS[i + 1];
    if (raw >= rawLo && raw <= rawHi) {
      const ratio = rawHi === rawLo ? 0 : (raw - rawLo) / (rawHi - rawLo);
      const scaled = scaledLo + ratio * (scaledHi - scaledLo);
      return Math.min(495, Math.max(5, roundToNearest5(scaled)));
    }
  }
  return raw <= 0 ? 5 : 495;
}
