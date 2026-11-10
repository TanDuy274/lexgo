import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Nhiều giọng đọc cho một từ: { "us": url, "uk": url } (tiếng Anh: Mỹ + Anh, như từ điển Cambridge /
 * Oxford; tiếng Trung / Nhật một giọng). `audio_url` giữ là giọng chính (giọng Mỹ với tiếng Anh) để các
 * chỗ đang dùng (lọc thiếu audio, điều kiện xuất bản bộ, học viên cũ) không đổi.
 */
export class VocabularyAudioVariants1790630000000 implements MigrationInterface {
  name = 'VocabularyAudioVariants1790630000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "content_svc"."vocabulary" ADD COLUMN "audio_variants" jsonb NOT NULL DEFAULT '{}'`,
    );
    // Audio hiện có đều sinh bằng giọng Mỹ (en-US) → ghi nhận là biến thể "us"
    await q.query(`
      UPDATE "content_svc"."vocabulary"
      SET audio_variants = jsonb_build_object('us', audio_url)
      WHERE language = 'en' AND audio_url IS NOT NULL AND audio_url <> ''`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "content_svc"."vocabulary" DROP COLUMN "audio_variants"`,
    );
  }
}
