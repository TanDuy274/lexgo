import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Bài nghe chép (Luyện Listening → Nghe chép): mốc thời gian từng câu trong audio của câu lẻ
 * Part 1/2 hoặc passage Part 3/4, kèm bản dịch và dạng sóng. Mỗi dòng thuộc đúng một nguồn.
 */
export class CreateDictationTracks1790590000000 implements MigrationInterface {
  name = 'CreateDictationTracks1790590000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE "content_svc"."dictation_tracks" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "question_id" uuid,
        "passage_id" uuid,
        "part_id" integer NOT NULL,
        "audio_url" text NOT NULL,
        "duration" real NOT NULL,
        "segments" jsonb NOT NULL,
        "peaks" jsonb NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_dictation_tracks" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_dictation_tracks_question" UNIQUE ("question_id"),
        CONSTRAINT "UQ_dictation_tracks_passage" UNIQUE ("passage_id"),
        CONSTRAINT "CHK_dictation_tracks_one_source"
          CHECK (("question_id" IS NULL) <> ("passage_id" IS NULL)),
        CONSTRAINT "FK_dictation_tracks_question" FOREIGN KEY ("question_id")
          REFERENCES "content_svc"."questions"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_dictation_tracks_passage" FOREIGN KEY ("passage_id")
          REFERENCES "content_svc"."passages"("id") ON DELETE CASCADE
      )`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE "content_svc"."dictation_tracks"`);
  }
}
