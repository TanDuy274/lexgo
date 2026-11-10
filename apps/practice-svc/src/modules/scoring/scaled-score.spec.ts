/**
 * F1 – Chấm điểm và quy đổi điểm TOEIC. Mỗi `it` là một ca UTCID trong scripts/testing/specs/F1.json
 * (sheet F1_ChamDiem của docs/testing/Lexgo_TestCase.xlsx); sửa ca ở một bên thì sửa cả hai.
 *
 * Đi đúng đường chấm của ScoringService: partCounts của đề → questionsInScope() → loadConversionTable()
 * → computeScaledScores(). Ca "Đã seed" dùng một bảng mẫu của kỳ thi (SAMPLE_ANCHORS), cố ý KHÁC công thức
 * chung raw × 4,95 để thấy rõ có tra bảng thì dùng bảng, không có thì dùng công thức.
 */
import type { DataSource } from 'typeorm';
import {
  type ScaledScores,
  computeScaledScores,
  loadConversionTable,
  questionsInScope,
} from './scaled-score';

type PartCount = { part: number; skill: string; n: number };

const L = (part: number, n: number): PartCount => ({
  part,
  skill: 'listening',
  n,
});
const R = (part: number, n: number): PartCount => ({
  part,
  skill: 'reading',
  n,
});

/** Cấu trúc đề (partCounts từ content-svc POST /internal/grading) */
const STRUCTURES: Record<string, PartCount[]> = {
  'Full: 100 + 100': [
    L(1, 6),
    L(2, 25),
    L(3, 39),
    L(4, 30),
    R(5, 30),
    R(6, 16),
    R(7, 54),
  ],
  'Mini: 31 + 39': [
    L(1, 2),
    L(2, 8),
    L(3, 12),
    L(4, 9),
    R(5, 15),
    R(6, 8),
    R(7, 16),
  ],
  // Câu đã trả lời không còn trong đề (bị gỡ sau khi học viên làm)
  'Lệch dữ liệu: 30 + 100': [L(1, 6), L(2, 24), R(5, 30), R(6, 16), R(7, 54)],
  'Chỉ Nghe: 31 + 0': [L(1, 2), L(2, 8), L(3, 12), L(4, 9)],
  'Không có câu nào': [],
};

const EXAM_ID = 1;

/** Bảng mẫu: mốc (raw / 100 câu → điểm), nội suy tuyến tính giữa các mốc rồi làm tròn bội 5 */
const SAMPLE_ANCHORS: [number, number][] = [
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

function sampleScaled(raw: number): number {
  const i = SAMPLE_ANCHORS.findIndex(([r]) => r >= raw);
  if (i <= 0) return SAMPLE_ANCHORS[0][1];
  const [rawLo, lo] = SAMPLE_ANCHORS[i - 1];
  const [rawHi, hi] = SAMPLE_ANCHORS[i];
  const scaled = lo + ((raw - rawLo) / (rawHi - rawLo)) * (hi - lo);
  return Math.min(495, Math.max(5, Math.round(scaled / 5) * 5));
}

/** db giả: trả bảng score_conversion_tables của kỳ thi (mỗi raw 0–100 một hàng, cả 2 kỹ năng) */
const seededDb = () =>
  ({
    query: jest.fn((_sql: string, params: unknown[]) => {
      expect(params).toEqual([EXAM_ID]);
      return Promise.resolve(
        ['listening', 'reading'].flatMap((skill) =>
          Array.from({ length: 101 }, (_, raw) => ({
            skill,
            raw_score_min: raw,
            raw_score_max: raw,
            scaled_score: String(sampleScaled(raw)), // pg trả numeric dạng chuỗi
          })),
        ),
      );
    }),
  }) as unknown as DataSource;

async function score(
  table: 'Đã seed' | 'Chưa có',
  scope: string | null,
  structure: keyof typeof STRUCTURES,
  listening: number,
  reading: number,
): Promise<ScaledScores> {
  // Chưa có bảng: đề không gắn kỳ thi → loadConversionTable trả bảng rỗng → công thức dự phòng
  const conversion =
    table === 'Đã seed'
      ? await loadConversionTable(seededDb(), EXAM_ID)
      : await loadConversionTable(seededDb(), null);
  return computeScaledScores(
    { listening, reading },
    questionsInScope(STRUCTURES[structure], scope),
    conversion,
  );
}

const expectScores = (
  s: ScaledScores,
  listening: number | null,
  reading: number | null,
  total: number | null,
) =>
  expect(s).toEqual({
    listeningScaled: listening,
    readingScaled: reading,
    totalScaled: total,
  });

describe('F1 – Chấm điểm và quy đổi điểm TOEIC', () => {
  it('UTCID01: Full test, tra bảng quy đổi', async () => {
    expectScores(
      await score('Đã seed', 'full', 'Full: 100 + 100', 80, 70),
      430,
      380,
      810,
    );
  });

  it('UTCID02: Full test, chưa có bảng → công thức dự phòng', async () => {
    expectScores(
      await score('Chưa có', 'full', 'Full: 100 + 100', 80, 70),
      395,
      345,
      740,
    );
  });

  it('UTCID03: Mini test 23/31 → 74/100, 30/39 → 77/100', async () => {
    expectScores(
      await score('Đã seed', 'full', 'Mini: 31 + 39', 23, 30),
      400,
      415,
      815,
    );
  });

  it('UTCID04: chỉ làm phần Nghe → không có điểm Đọc, không có tổng', async () => {
    expectScores(
      await score('Đã seed', 'listening', 'Full: 100 + 100', 60, 0),
      330,
      null,
      null,
    );
  });

  it('UTCID05: luyện Part 5 + 6 (46 câu), 23/46 → 50/100', async () => {
    expectScores(
      await score('Đã seed', 'parts-part5_part6', 'Full: 100 + 100', 0, 23),
      null,
      275,
      null,
    );
  });

  it('UTCID06: không đúng câu nào → điểm sàn 5', async () => {
    expectScores(
      await score('Chưa có', 'full', 'Full: 100 + 100', 0, 0),
      5,
      5,
      10,
    );
  });

  it('UTCID07: sát biên, đúng 1 câu và 99 câu', async () => {
    expectScores(
      await score('Chưa có', 'full', 'Full: 100 + 100', 1, 99),
      5,
      490,
      495,
    );
  });

  it('UTCID08: Full test đúng hết → 495 + 495', async () => {
    expectScores(
      await score('Chưa có', 'full', 'Full: 100 + 100', 100, 100),
      495,
      495,
      990,
    );
  });

  it('UTCID09: Mini test đúng hết 31 + 39 → 990', async () => {
    expectScores(
      await score('Đã seed', 'full', 'Mini: 31 + 39', 31, 39),
      495,
      495,
      990,
    );
  });

  it('UTCID10: không gửi scope → chấm như cả đề', async () => {
    expectScores(
      await score('Chưa có', null, 'Full: 100 + 100', 50, 50),
      250,
      250,
      500,
    );
  });

  it('UTCID11: scope không nhận ra → chấm như cả đề', async () => {
    expectScores(
      await score('Chưa có', 'abc', 'Full: 100 + 100', 50, 50),
      250,
      250,
      500,
    );
  });

  it('UTCID12: số câu đúng > số câu của đề → tối đa 100/100', async () => {
    expectScores(
      await score('Đã seed', 'full', 'Lệch dữ liệu: 30 + 100', 32, 70),
      495,
      380,
      875,
    );
  });

  it('UTCID13: không có câu nào trong phạm vi → không có điểm', async () => {
    expectScores(
      await score('Đã seed', 'full', 'Không có câu nào', 0, 0),
      null,
      null,
      null,
    );
  });

  it('UTCID14: chỉ làm phần Đọc → không có điểm Nghe, không có tổng', async () => {
    expectScores(
      await score('Đã seed', 'reading', 'Full: 100 + 100', 0, 70),
      null,
      380,
      null,
    );
  });

  it('UTCID15: bài luyện mục tiêu (targeted) → chấm như cả đề', async () => {
    expectScores(
      await score('Đã seed', 'targeted', 'Full: 100 + 100', 80, 70),
      430,
      380,
      810,
    );
  });

  it('UTCID16: luyện Part 5 + 6 trên đề chỉ có phần Nghe → không có điểm', async () => {
    expectScores(
      await score('Đã seed', 'parts-part5_part6', 'Chỉ Nghe: 31 + 0', 0, 0),
      null,
      null,
      null,
    );
  });
});
