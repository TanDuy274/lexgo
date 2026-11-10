/**
 * Seed script — bảng quy đổi điểm thô → điểm quy đổi (score_conversion_tables), practice-svc.
 * Chạy bằng: npm run seed:score-conversion
 *
 * Ghi bảng theo đúng công thức chung `raw × 4,95` (src/modules/scoring/score-formula.ts, KHÔNG phải bảng
 * chính thức của ETS — ETS không công bố), nên seed hay không thì điểm chấm vẫn như nhau và vẫn khớp điểm
 * dự đoán của analytics-svc. Muốn dùng bảng riêng của một kỳ thi thì nạp vào bảng này, và sửa
 * `raw_to_scaled` của analytics-svc theo.
 */
import * as dotenv from 'dotenv';
import * as path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../../../.env.local') });
import { DataSource } from 'typeorm';
import { linearScaled } from '../../modules/scoring/score-formula';

const DB_SCHEMA = 'practice_svc';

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
          const scaledScore = linearScaled(raw);
          await q.query(
            `INSERT INTO ${DB_SCHEMA}.score_conversion_tables
               (exam_id, skill, raw_score_min, raw_score_max, scaled_score)
             VALUES ($1, $2, $3, $3, $4)`,
            [examId, skill, raw, scaledScore],
          );
        }
      }
      console.log(`Đã seed bảng quy đổi (raw × 4,95) cho exam_id=${examId}`);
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
