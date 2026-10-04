/**
 * Tính lại điểm quy đổi (attempt_scores) của mọi lượt đã nộp theo cách chấm hiện tại
 * (src/modules/scoring/scaled-score.ts), không chấm lại từng câu (is_correct giữ nguyên).
 * Dùng sau khi đổi cách quy đổi: Mini / làm theo phần trước đây bị đổi như đề 100 câu,
 * hoặc sau khi seed bảng quy đổi (npm run seed:score-conversion).
 *
 *   npm run rescore:attempts            # chỉ in thay đổi
 *   npm run rescore:attempts -- --apply # ghi vào DB
 *
 * Trong Docker: docker compose exec practice-svc npm run rescore:attempts -- --apply
 * --apply cũng sửa score_achieved của task mini_test / full_test trong lộ trình (ghi lúc nộp bài).
 * Không đụng analytics-svc: mastery / dự đoán điểm tính từ từng câu, không dùng điểm quy đổi.
 * Kỹ năng của câu và số câu của đề lấy từ content-svc (POST /internal/grading), cần content-svc đang chạy.
 */
import * as dotenv from 'dotenv';
import * as path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../../../.env.local') });
import { DataSource } from 'typeorm';
import {
  ConversionTable,
  ScaledScores,
  Skill,
  computeScaledScores,
  loadConversionTable,
  questionsInScope,
} from '../../modules/scoring/scaled-score';
import { fetchGrading } from '../../common/clients/content-svc.client';

const KEYS = [
  ['listening', 'listeningScaled', 495],
  ['reading', 'readingScaled', 495],
  ['total', 'totalScaled', 990],
] as const;

async function main() {
  const apply = process.argv.includes('--apply');
  const ds = new DataSource({
    type: 'postgres',
    url: process.env.DATABASE_URL,
    entities: [],
    synchronize: false,
  });
  await ds.initialize();

  const attempts: {
    id: string;
    user_id: string;
    test_id: string;
    scope: string | null;
  }[] = await ds.query(
    `SELECT a.id, a.user_id, a.test_id, a.scope
       FROM practice_svc.attempts a
      WHERE a.status = 'submitted'
      ORDER BY a.submitted_at`,
  );
  const tables = new Map<number, ConversionTable>();
  let changed = 0;

  for (const a of attempts) {
    const answers: { question_id: string; is_correct: boolean | null }[] =
      await ds.query(
        `SELECT question_id, is_correct FROM practice_svc.attempt_answers WHERE attempt_id = $1`,
        [a.id],
      );
    const grading = await fetchGrading(
      a.test_id,
      answers.map((r) => r.question_id),
    );
    const correct: Record<Skill, number> = { listening: 0, reading: 0 };
    for (const r of answers) {
      const skill = grading.questions[r.question_id]?.skill;
      if (r.is_correct && skill) correct[skill]++;
    }

    const examId = grading.test?.examId ?? 0;
    if (!tables.has(examId))
      tables.set(examId, await loadConversionTable(ds, grading.test?.examId));
    const next: ScaledScores = computeScaledScores(
      correct,
      questionsInScope(grading.test?.partCounts ?? [], a.scope),
      tables.get(examId)!,
    );

    const oldRows: { skill: string; score: string }[] = await ds.query(
      `SELECT skill, score FROM practice_svc.attempt_scores WHERE attempt_id = $1`,
      [a.id],
    );
    const old = new Map(oldRows.map((r) => [r.skill, Number(r.score)]));
    const same = KEYS.every(
      ([skill, key]) => (old.get(skill) ?? null) === next[key],
    );
    if (same) continue;
    changed++;

    const fmt = (l?: number | null, r?: number | null, t?: number | null) =>
      `L ${l ?? '—'} · R ${r ?? '—'} · Tổng ${t ?? '—'}`;
    console.log(
      `${a.id}  đề ${a.test_id.slice(0, 8)} ${(a.scope ?? '').padEnd(10)} ` +
        `${fmt(old.get('listening'), old.get('reading'), old.get('total'))}  →  ` +
        fmt(next.listeningScaled, next.readingScaled, next.totalScaled),
    );
    if (!apply) continue;

    await ds.transaction(async (m) => {
      await m.query(
        `DELETE FROM practice_svc.attempt_scores WHERE attempt_id = $1`,
        [a.id],
      );
      for (const [skill, key, max] of KEYS) {
        if (next[key] == null) continue;
        await m.query(
          `INSERT INTO practice_svc.attempt_scores (attempt_id, skill, score, max_score)
           VALUES ($1, $2, $3, $4)`,
          [a.id, skill, next[key], max],
        );
      }
      // Task mini_test / full_test của lộ trình lưu điểm tổng lúc nộp (processAttemptSubmitted)
      const oldTotal = old.get('total');
      if (oldTotal != null)
        await m.query(
          `UPDATE practice_svc.learning_path_tasks t
              SET score_achieved = $1
             FROM practice_svc.learning_path_modules lm
             JOIN practice_svc.learning_paths lp ON lp.id = lm.path_id
            WHERE t.module_id = lm.id AND lp.user_id = $2
              AND t.reference_id = $3 AND t.score_achieved = $4`,
          [next.totalScaled ?? 0, a.user_id, a.test_id, oldTotal],
        );
    });
  }

  console.log(
    `${changed}/${attempts.length} lượt có điểm thay đổi${apply ? ', đã ghi.' : ' (chưa ghi, thêm --apply để ghi).'}`,
  );
  await ds.destroy();
}

main().catch((err) => {
  console.error('Tính lại điểm thất bại:', err);
  process.exit(1);
});
