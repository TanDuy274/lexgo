import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Kho tri thức RAG có cấu trúc: loại (ngữ pháp / chiến thuật / từ vựng / mẹo), Part áp dụng, nối với
 * danh mục (mã chủ đề ngữ pháp, mã dạng câu), ví dụ, từ khóa, trạng thái nháp / đã duyệt, model đã
 * tạo vector (đổi model thì biết phải tạo lại). slug để seed chạy lại không tạo trùng.
 * Gắn nhãn sơ bộ cho các mục cũ theo tiêu đề; mục cũ giữ "published" để RAG đang dùng không gián đoạn.
 */
export class StructureKnowledgeBase1790530000000 implements MigrationInterface {
  name = 'StructureKnowledgeBase1790530000000';

  public async up(q: QueryRunner): Promise<void> {
    const t = `"content_svc"."knowledge_bases"`;
    await q.query(`ALTER TABLE ${t}
      ADD COLUMN IF NOT EXISTS "slug" varchar(120),
      ADD COLUMN IF NOT EXISTS "kind" varchar(20) NOT NULL DEFAULT 'grammar',
      ADD COLUMN IF NOT EXISTS "parts" smallint[] NOT NULL DEFAULT '{}',
      ADD COLUMN IF NOT EXISTS "grammar_topic_code" varchar(50),
      ADD COLUMN IF NOT EXISTS "format_code" varchar(50),
      ADD COLUMN IF NOT EXISTS "examples" text,
      ADD COLUMN IF NOT EXISTS "keywords" text,
      ADD COLUMN IF NOT EXISTS "status" varchar(20) NOT NULL DEFAULT 'draft',
      ADD COLUMN IF NOT EXISTS "embedding_model" varchar(60),
      ADD COLUMN IF NOT EXISTS "updated_by" uuid`);
    await q.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_knowledge_bases_slug" ON ${t} ("slug") WHERE "slug" IS NOT NULL`,
    );

    // Mục cũ: đang được RAG dùng → published; gắn loại / Part / chủ đề theo tiêu đề
    await q.query(`UPDATE ${t} SET "status" = 'published'`);
    await q.query(
      `UPDATE ${t} SET "kind" = 'strategy', "parts" = '{7}' WHERE "title" ILIKE 'Chiến thuật Part 7%'`,
    );
    await q.query(
      `UPDATE ${t} SET "kind" = 'strategy', "parts" = '{5,6}', "format_code" = 'vocabulary' WHERE "title" ILIKE 'Câu hỏi từ vựng%'`,
    );
    await q.query(
      `UPDATE ${t} SET "parts" = '{5,6}' WHERE "kind" = 'grammar' AND "parts" = '{}'`,
    );
    const topics: [string, string][] = [
      ['Thì %', 'tense'],
      ['Câu điều kiện%', 'conditional'],
      ['Mệnh đề quan hệ%', 'relative-clause'],
      ['Giới từ%', 'conjunction'],
      ['Liên từ%', 'conjunction'],
      ['Cấu trúc Either%', 'conjunction'],
      ['Sự hòa hợp%', 'agreement'],
      ['Thể bị động%', 'passive'],
      ['Từ loại%', 'part-of-speech'],
      ['Động từ khiếm khuyết%', 'modal'],
    ];
    for (const [pattern, code] of topics)
      await q.query(
        `UPDATE ${t} SET "grammar_topic_code" = $1 WHERE "title" ILIKE $2 AND "grammar_topic_code" IS NULL`,
        [code, pattern],
      );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(
      `DROP INDEX IF EXISTS "content_svc"."UQ_knowledge_bases_slug"`,
    );
    await q.query(`ALTER TABLE "content_svc"."knowledge_bases"
      DROP COLUMN IF EXISTS "slug", DROP COLUMN IF EXISTS "kind", DROP COLUMN IF EXISTS "parts",
      DROP COLUMN IF EXISTS "grammar_topic_code", DROP COLUMN IF EXISTS "format_code",
      DROP COLUMN IF EXISTS "examples", DROP COLUMN IF EXISTS "keywords", DROP COLUMN IF EXISTS "status",
      DROP COLUMN IF EXISTS "embedding_model", DROP COLUMN IF EXISTS "updated_by"`);
  }
}
