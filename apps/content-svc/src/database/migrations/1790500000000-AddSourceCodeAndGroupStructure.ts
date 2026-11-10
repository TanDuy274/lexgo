import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Chuẩn đề TOEIC LR (docs/chuan_de_toeic_lr.md §4):
 * - Nguồn (mock | ai | manual | import) + mã hiển thị (P5-0031, P7-0012) cho câu lẻ và nhóm câu.
 * - Nhóm câu: danh sách văn bản (Part 7 đôi/ba), số người nói (Part 3).
 * - Loại văn bản có tên tiếng Anh để ghép "refer to the following …".
 * Dữ liệu hiện có đều là mock (dauenglish): gắn nguồn mock, cấp mã theo thứ tự trong đề gốc.
 */
export class AddSourceCodeAndGroupStructure1790500000000 implements MigrationInterface {
  name = 'AddSourceCodeAndGroupStructure1790500000000';

  public async up(q: QueryRunner): Promise<void> {
    for (const t of ['questions', 'passages']) {
      await q.query(`ALTER TABLE "content_svc"."${t}"
        ADD COLUMN IF NOT EXISTS "source" varchar(20) NOT NULL DEFAULT 'manual',
        ADD COLUMN IF NOT EXISTS "source_ref" varchar(120),
        ADD COLUMN IF NOT EXISTS "code" varchar(20)`);
      await q.query(
        `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_${t}_code" ON "content_svc"."${t}" ("code")`,
      );
    }
    await q.query(`ALTER TABLE "content_svc"."passages"
      ADD COLUMN IF NOT EXISTS "documents" jsonb,
      ADD COLUMN IF NOT EXISTS "speaker_count" smallint`);
    await q.query(`ALTER TABLE "content_svc"."passage_types"
      ADD COLUMN IF NOT EXISTS "label_en" varchar(100)`);
    await q.query(`CREATE TABLE IF NOT EXISTS "content_svc"."code_counters" (
      "prefix" varchar(10) PRIMARY KEY,
      "last" integer NOT NULL DEFAULT 0)`);

    // Dữ liệu hiện có = mock từ dauenglish
    for (const t of ['questions', 'passages']) {
      await q.query(
        `UPDATE "content_svc"."${t}" SET "source" = 'mock', "source_ref" = 'dauenglish'`,
      );
    }

    // Mã nhóm câu: theo số câu nhỏ nhất trong các đề, rồi ngày tạo
    await q.query(`
      WITH ranked AS (
        SELECT p.id, pt.code AS part,
               ROW_NUMBER() OVER (
                 PARTITION BY pt.code
                 ORDER BY MIN(tq.order_no) NULLS LAST, MIN(p.created_at), p.id
               ) AS n
        FROM content_svc.passages p
        JOIN content_svc.parts pt ON pt.id = p.part_id
        LEFT JOIN content_svc.questions qq ON qq.passage_id = p.id
        LEFT JOIN content_svc.test_questions tq ON tq.question_id = qq.id
        GROUP BY p.id, pt.code
      )
      UPDATE content_svc.passages p
      SET code = r.part || '-' || lpad(r.n::text, 4, '0')
      FROM ranked r WHERE r.id = p.id`);

    // Mã câu lẻ (không thuộc nhóm)
    await q.query(`
      WITH ranked AS (
        SELECT qq.id, pt.code AS part,
               ROW_NUMBER() OVER (
                 PARTITION BY pt.code
                 ORDER BY MIN(tq.order_no) NULLS LAST, qq.created_at, qq.id
               ) AS n
        FROM content_svc.questions qq
        JOIN content_svc.parts pt ON pt.id = qq.part_id
        LEFT JOIN content_svc.test_questions tq ON tq.question_id = qq.id
        WHERE qq.passage_id IS NULL
        GROUP BY qq.id, pt.code
      )
      UPDATE content_svc.questions qq
      SET code = r.part || '-' || lpad(r.n::text, 4, '0')
      FROM ranked r WHERE r.id = qq.id`);

    // Bộ đếm tiếp tục từ số lớn nhất đã cấp
    await q.query(`
      INSERT INTO content_svc.code_counters (prefix, last)
      SELECT split_part(code, '-', 1), MAX(split_part(code, '-', 2)::int)
      FROM (
        SELECT code FROM content_svc.passages WHERE code IS NOT NULL
        UNION ALL
        SELECT code FROM content_svc.questions WHERE code IS NOT NULL
      ) c
      GROUP BY 1
      ON CONFLICT (prefix) DO UPDATE SET last = EXCLUDED.last`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE IF EXISTS "content_svc"."code_counters"`);
    await q.query(
      `ALTER TABLE "content_svc"."passage_types" DROP COLUMN IF EXISTS "label_en"`,
    );
    await q.query(`ALTER TABLE "content_svc"."passages"
      DROP COLUMN IF EXISTS "documents",
      DROP COLUMN IF EXISTS "speaker_count"`);
    for (const t of ['questions', 'passages']) {
      await q.query(`DROP INDEX IF EXISTS "content_svc"."UQ_${t}_code"`);
      await q.query(`ALTER TABLE "content_svc"."${t}"
        DROP COLUMN IF EXISTS "code",
        DROP COLUMN IF EXISTS "source_ref",
        DROP COLUMN IF EXISTS "source"`);
    }
  }
}
