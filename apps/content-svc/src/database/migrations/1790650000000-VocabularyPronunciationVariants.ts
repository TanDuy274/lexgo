import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Phiên âm theo giọng: { "us": "/…/", "uk": "/…/" } (tiếng Anh: IPA Mỹ + Anh như từ điển Cambridge / Oxford),
 * đi cùng `audio_variants` để mỗi giọng đọc có phiên âm riêng. `pronunciation` giữ là phiên âm chính (Mỹ) để
 * các chỗ đang dùng không đổi. Không tự suy từ `pronunciation` cũ (chưa biết là giọng nào): script ai-svc
 * `fill_vocab_pronunciations.py` điền bù cho từ đang có.
 */
export class VocabularyPronunciationVariants1790650000000 implements MigrationInterface {
  name = 'VocabularyPronunciationVariants1790650000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "content_svc"."vocabulary" ADD COLUMN "pronunciation_variants" jsonb NOT NULL DEFAULT '{}'`,
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "content_svc"."vocabulary" DROP COLUMN "pronunciation_variants"`,
    );
  }
}
