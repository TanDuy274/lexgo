/**
 * Gắn dạng câu Part 2 (Wh-, Yes/No, đuôi / phủ định, lựa chọn, đề nghị, trần thuật) cho câu đã có trong ngân hàng,
 * theo câu chữ của câu hỏi (modules/questions/listening-formats.ts, cùng luật khi lưu câu mới).
 * Câu đã có dạng Part 2 (người soạn chọn) giữ nguyên; dạng không thuộc Part 2 (vd. "detail") bị bỏ.
 * Cần chạy npm run seed:taxonomy trước (danh mục dạng câu Part 1/2).
 *
 *   npm run label:p2-formats             # chỉ in thống kê và các câu sẽ đổi
 *   npm run label:p2-formats -- --apply  # ghi
 */
import AppDataSource from '../../data-source';
import {
  P2_FORMATS,
  part2FormatCodes,
} from '../modules/questions/listening-formats';

async function run() {
  const apply = process.argv.includes('--apply');
  await AppDataSource.initialize();
  try {
    const em = AppDataSource.manager;
    const ids = new Map<string, number>(
      (
        await em.query(
          `SELECT id, code FROM content_svc.question_formats WHERE code = ANY($1)`,
          [P2_FORMATS],
        )
      ).map((r: { id: number; code: string }) => [r.code, r.id]),
    );
    if (ids.size < P2_FORMATS.length)
      throw new Error(
        'Thiếu dạng câu Part 2 trong danh mục: chạy npm run seed:taxonomy trước.',
      );

    const rows: {
      id: string;
      code: string | null;
      content: string;
      formats: string[];
    }[] = await em.query(
      `SELECT q.id, q.code, q.content,
                COALESCE((SELECT array_agg(f.code ORDER BY f.code) FROM content_svc.question_question_formats x
                            JOIN content_svc.question_formats f ON f.id = x.format_id
                           WHERE x.question_id = q.id), '{}') AS formats
           FROM content_svc.questions q JOIN content_svc.parts p ON p.id = q.part_id
          WHERE p.code = 'P2' AND q.deleted_at IS NULL
          ORDER BY q.code`,
    );
    const counts: Record<string, number> = {};
    const changes = rows
      .map((r) => ({ ...r, next: part2FormatCodes(r.content, r.formats) }))
      .filter((r) => {
        r.next.forEach((c) => (counts[c] = (counts[c] ?? 0) + 1));
        return r.next.join() !== [...r.formats].sort().join();
      });
    console.log(`${rows.length} câu Part 2 — theo dạng:`, counts);
    for (const r of changes)
      console.log(
        `  ${r.code ?? r.id}: [${r.formats.join(', ')}] → [${r.next.join(', ')}]  ${r.content.slice(0, 70)}`,
      );
    if (!apply) {
      console.log(
        `${changes.length} câu sẽ đổi. Chạy thử: thêm --apply để ghi.`,
      );
      return;
    }
    await em.transaction(async (tx) => {
      for (const r of changes) {
        await tx.query(
          `DELETE FROM content_svc.question_question_formats WHERE question_id = $1`,
          [r.id],
        );
        await tx.query(
          `INSERT INTO content_svc.question_question_formats (question_id, format_id)
           SELECT $1, unnest($2::int[])`,
          [r.id, r.next.map((c) => ids.get(c))],
        );
      }
    });
    console.log(`✅ Đã gắn dạng câu cho ${changes.length} câu Part 2.`);
  } finally {
    await AppDataSource.destroy();
  }
}

run().catch((e) => {
  console.error('❌', e.message ?? e);
  process.exit(1);
});
