/**
 * Điền dữ liệu câu hỏi lưu kèm (part_number, skill, grammar_topic_ids, vocab_topic_ids, pool) cho
 * attempt_answers chấm trước migration AddQuestionFactsToAttemptAnswers. Lấy từ content-svc
 * (POST /internal/grading), cần content-svc đang chạy. Không đổi is_correct / điểm.
 *
 *   npm run backfill:answer-facts           # chỉ dòng còn trống
 *   npm run backfill:answer-facts -- --all  # làm lại mọi dòng (vd. sau khi admin sửa nhãn chủ đề)
 *
 * Trong Docker: docker compose exec practice-svc npm run backfill:answer-facts
 */
import * as dotenv from 'dotenv';
import * as path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../../../.env.local') });
import { DataSource } from 'typeorm';
import { fetchGrading } from '../../common/clients/content-svc.client';

async function main() {
  const all = process.argv.includes('--all');
  const ds = new DataSource({
    type: 'postgres',
    url: process.env.DATABASE_URL,
    entities: [],
    synchronize: false,
  });
  await ds.initialize();

  const attempts: { id: string; test_id: string }[] = await ds.query(
    `SELECT a.id, a.test_id FROM practice_svc.attempts a
      WHERE EXISTS (SELECT 1 FROM practice_svc.attempt_answers aa
                     WHERE aa.attempt_id = a.id ${all ? '' : 'AND aa.pool IS NULL'})
      ORDER BY a.submitted_at`,
  );
  let rows = 0;
  let missing = 0;
  for (const a of attempts) {
    const answers: { id: string; question_id: string }[] = await ds.query(
      `SELECT id, question_id FROM practice_svc.attempt_answers
        WHERE attempt_id = $1 ${all ? '' : 'AND pool IS NULL'}`,
      [a.id],
    );
    const grading = await fetchGrading(
      a.test_id,
      answers.map((r) => r.question_id),
    );
    await ds.transaction(async (m) => {
      for (const r of answers) {
        const q = grading.questions[r.question_id];
        if (!q) {
          missing++;
          continue;
        }
        await m.query(
          `UPDATE practice_svc.attempt_answers
              SET part_number = $2, skill = $3, grammar_topic_ids = $4, vocab_topic_ids = $5, pool = $6
            WHERE id = $1`,
          [r.id, q.part, q.skill, q.grammarTopicIds, q.vocabTopicIds, q.pool],
        );
        rows++;
      }
    });
  }
  console.log(
    `Đã điền ${rows} câu trả lời của ${attempts.length} lượt` +
      (missing
        ? `; ${missing} câu không còn trong content-svc (để trống)`
        : '') +
      '.',
  );
  await ds.destroy();
}

main().catch((err) => {
  console.error('Điền dữ liệu câu hỏi thất bại:', err);
  process.exit(1);
});
