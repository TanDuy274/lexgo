import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Thông tin học kèm mỗi từ (như thẻ từ của các app luyện TOEIC): bản dịch câu ví dụ, họ từ, đồng nghĩa,
 * trái nghĩa, cụm từ hay đi kèm. Mảng JSON [{ word, partOfSpeech?, meaningVi }] / [{ phrase, meaningVi }].
 */
export class VocabularyRichDetails1790620000000 implements MigrationInterface {
  name = 'VocabularyRichDetails1790620000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE "content_svc"."vocabulary"
        ADD COLUMN "example_translation" text,
        ADD COLUMN "word_family" jsonb NOT NULL DEFAULT '[]',
        ADD COLUMN "synonyms" jsonb NOT NULL DEFAULT '[]',
        ADD COLUMN "antonyms" jsonb NOT NULL DEFAULT '[]',
        ADD COLUMN "collocations" jsonb NOT NULL DEFAULT '[]'`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE "content_svc"."vocabulary"
        DROP COLUMN "collocations",
        DROP COLUMN "antonyms",
        DROP COLUMN "synonyms",
        DROP COLUMN "word_family",
        DROP COLUMN "example_translation"`);
  }
}
