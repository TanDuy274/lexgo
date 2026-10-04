/**
 * Seed script — bảng quy đổi điểm thô → điểm quy đổi (score_conversion_tables), practice-svc.
 * Chạy bằng: npm run seed:score-conversion
 *
 * QUAN TRỌNG: đây là bảng quy đổi XẤP XỈ, tham khảo từ các mốc thường được dùng trong tài
 * liệu luyện thi TOEIC phổ biến (KHÔNG phải bảng chính thức của ETS — ETS không công bố
 * công thức quy đổi chính xác). Dùng nội suy tuyến tính giữa các mốc rồi làm tròn về bội
 * số 5, giống cách các bảng tham khảo phổ biến trình bày. Listening và Reading dùng chung
 * 1 đường cong xấp xỉ (đơn giản hoá — thực tế 2 kỹ năng có thể lệch nhau đôi chút).
 */
import * as dotenv from 'dotenv';
import * as path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../../../.env.local') });
import { DataSource } from 'typeorm';

const DB_SCHEMA = 'practice_svc';

// Mốc (raw đúng trên 100 câu) → (điểm quy đổi), nội suy tuyến tính giữa các mốc.
const ANCHORS: [number, number][] = [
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

const CONTENT_SVC_URL =
  process.env.CONTENT_SVC_URL ?? 'http://content-svc:3002';

async function fetchExamIds(): Promise<number[]> {
  try {
    const res = await fetch(`${CONTENT_SVC_URL}/taxonomy/exams`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`content-svc trả ${res.status}`);
    const exams = (await res.json()) as { id: number }[];
    if (exams.length) return exams.map((e) => e.id);
  } catch (e) {
    console.warn(
      `Không lấy được danh sách kỳ thi (${(e as Error).message}), seed cho exam_id=1`,
    );
  }
  return [1];
}

function roundToNearest5(x: number): number {
  return Math.round(x / 5) * 5;
}

function scaledFor(raw: number): number {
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

async function seed() {
  const ds = new DataSource({
    type: 'postgres',
    url: process.env.DATABASE_URL,
    schema: DB_SCHEMA,
    entities: [],
    synchronize: false,
  });
  await ds.initialize();
  const q = ds.createQueryRunner();
  await q.connect();
  await q.startTransaction();

  try {
    // Danh sách kỳ thi lấy từ taxonomy của content-svc (practice-svc không đọc schema content_svc)
    const examIds: number[] = await fetchExamIds();

    // Không có unique constraint trên (exam_id, skill, raw_score_min, raw_score_max) —
    // xoá trước rồi seed lại để script chạy lại nhiều lần không bị nhân đôi dữ liệu.
    await q.query(
      `DELETE FROM ${DB_SCHEMA}.score_conversion_tables WHERE exam_id = ANY($1)`,
      [examIds],
    );

    for (const examId of examIds) {
      for (const skill of ['listening', 'reading']) {
        for (let raw = 0; raw <= 100; raw++) {
          const scaledScore = scaledFor(raw);
          await q.query(
            `INSERT INTO ${DB_SCHEMA}.score_conversion_tables
               (exam_id, skill, raw_score_min, raw_score_max, scaled_score)
             VALUES ($1, $2, $3, $3, $4)`,
            [examId, skill, raw, scaledScore],
          );
        }
      }
      console.log(`Đã seed bảng quy đổi (xấp xỉ) cho exam_id=${examId}`);
    }

    await q.commitTransaction();
    console.log(
      `Hoàn tất seed score_conversion_tables cho ${examIds.length} exam_id.`,
    );
  } catch (err) {
    await q.rollbackTransaction();
    console.error('Seed score-conversion thất bại:', err);
    throw err;
  } finally {
    await q.release();
    await ds.destroy();
  }
}

seed()
  .then(() => process.exit(0))
  .catch(() => process.exit(1));
