import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Bộ từ thành đơn vị nội dung cho học viên: trạng thái nháp / xuất bản (học viên chỉ thấy bộ đã
 * xuất bản), nhóm bộ (vd. "Theo đề luyện"), ngôn ngữ + cấp độ (CEFR / HSK / JLPT) và thứ tự trong nhóm.
 * Bộ đang có giữ `published` để học viên vẫn thấy như cũ; bộ hệ thống tạo mới bắt đầu ở `draft`.
 */
export class VocabularySetPublishing1790610000000 implements MigrationInterface {
  name = 'VocabularySetPublishing1790610000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE "content_svc"."vocabulary_sets"
        ADD COLUMN "status" character varying(20) NOT NULL DEFAULT 'published',
        ADD COLUMN "group_name" character varying(100),
        ADD COLUMN "language" character varying(10) NOT NULL DEFAULT 'en',
        ADD COLUMN "level" character varying(10),
        ADD COLUMN "sort_order" integer NOT NULL DEFAULT 0,
        ADD CONSTRAINT "CHK_vocabulary_sets_status" CHECK ("status" IN ('draft', 'published'))`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE "content_svc"."vocabulary_sets"
        DROP CONSTRAINT "CHK_vocabulary_sets_status",
        DROP COLUMN "sort_order",
        DROP COLUMN "level",
        DROP COLUMN "language",
        DROP COLUMN "group_name",
        DROP COLUMN "status"`);
  }
}
