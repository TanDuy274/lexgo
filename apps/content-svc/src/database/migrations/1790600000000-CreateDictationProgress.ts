import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Tiến độ nghe chép của học viên: mỗi câu (track + thứ tự câu) một dòng, giữ kết quả tốt nhất
 * (tự điền đúng > lật kiểm tra > xem đáp án). user_id tham chiếu mềm sang user_svc.users.
 */
export class CreateDictationProgress1790600000000 implements MigrationInterface {
  name = 'CreateDictationProgress1790600000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE "content_svc"."dictation_progress" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "user_id" uuid NOT NULL,
        "track_id" uuid NOT NULL,
        "segment_index" smallint NOT NULL,
        "result" character varying(10) NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_dictation_progress" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_dictation_progress_sentence" UNIQUE ("user_id", "track_id", "segment_index"),
        CONSTRAINT "CHK_dictation_progress_result"
          CHECK ("result" IN ('correct', 'checked', 'revealed')),
        CONSTRAINT "FK_dictation_progress_track" FOREIGN KEY ("track_id")
          REFERENCES "content_svc"."dictation_tracks"("id") ON DELETE CASCADE
      )`);
    await q.query(
      `CREATE INDEX "IDX_dictation_progress_user" ON "content_svc"."dictation_progress" ("user_id", "updated_at")`,
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE "content_svc"."dictation_progress"`);
  }
}
