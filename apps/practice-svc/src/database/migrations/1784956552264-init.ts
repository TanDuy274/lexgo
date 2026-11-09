import { MigrationInterface, QueryRunner } from 'typeorm';

export class Init1784956552264 implements MigrationInterface {
  name = 'Init1784956552264';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "practice_svc"."attempts_status_enum" AS ENUM('in_progress', 'submitted', 'abandoned')`,
    );
    await queryRunner.query(
      `CREATE TABLE "practice_svc"."attempts" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "test_id" uuid NOT NULL, "mode" character varying(20) NOT NULL, "time_limit_seconds" integer, "started_at" TIMESTAMP NOT NULL DEFAULT now(), "submitted_at" TIMESTAMP, "status" "practice_svc"."attempts_status_enum" NOT NULL DEFAULT 'in_progress', CONSTRAINT "PK_295ca261e361fd2fd217754dcac" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "practice_svc"."attempt_answers" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "question_id" uuid NOT NULL, "question_revision_id" uuid, "selected_choice_id" uuid, "answer_text" text, "answer_audio_url" text, "is_correct" boolean, "time_spent_seconds" integer, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "attempt_id" uuid, CONSTRAINT "PK_b5f6f0c32809f5b14da916e6f06" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "practice_svc"."attempt_answer_gradings_grader_type_enum" AS ENUM('ai', 'human')`,
    );
    await queryRunner.query(
      `CREATE TABLE "practice_svc"."attempt_answer_gradings" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "grader_type" "practice_svc"."attempt_answer_gradings_grader_type_enum" NOT NULL, "grader_id" uuid, "raw_score" numeric(4,2), "max_raw_score" numeric(4,2), "criteria_scores" jsonb, "feedback" text, "graded_at" TIMESTAMP NOT NULL DEFAULT now(), "attempt_answer_id" uuid, CONSTRAINT "PK_771f91f0f9835b5b057cf5b1950" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "practice_svc"."attempt_scores" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "skill" character varying(20) NOT NULL, "score" numeric(6,2), "max_score" numeric(6,2), "attempt_id" uuid, CONSTRAINT "UQ_bc50d35398f35b3a3f7217c459a" UNIQUE ("attempt_id", "skill"), CONSTRAINT "PK_de5d7efa438a33e7684d56029df" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "practice_svc"."score_conversion_tables" ("id" SERIAL NOT NULL, "exam_id" integer NOT NULL, "skill" character varying(20) NOT NULL, "raw_score_min" numeric(5,2) NOT NULL, "raw_score_max" numeric(5,2) NOT NULL, "scaled_score" integer NOT NULL, CONSTRAINT "CHK_a5339d0bcc9cd99c596858e7a0" CHECK ("raw_score_min" <= "raw_score_max"), CONSTRAINT "PK_7750824aa7d07bf36ca30452c3b" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."attempt_answers" ADD CONSTRAINT "FK_32015c863766540050618a1165c" FOREIGN KEY ("attempt_id") REFERENCES "practice_svc"."attempts"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."attempt_answer_gradings" ADD CONSTRAINT "FK_99066aa3b74f6fedeefc6a80017" FOREIGN KEY ("attempt_answer_id") REFERENCES "practice_svc"."attempt_answers"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."attempt_scores" ADD CONSTRAINT "FK_1bf5dcce9bf3bf2747574500313" FOREIGN KEY ("attempt_id") REFERENCES "practice_svc"."attempts"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."attempt_scores" DROP CONSTRAINT "FK_1bf5dcce9bf3bf2747574500313"`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."attempt_answer_gradings" DROP CONSTRAINT "FK_99066aa3b74f6fedeefc6a80017"`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."attempt_answers" DROP CONSTRAINT "FK_32015c863766540050618a1165c"`,
    );
    await queryRunner.query(
      `DROP TABLE "practice_svc"."score_conversion_tables"`,
    );
    await queryRunner.query(`DROP TABLE "practice_svc"."attempt_scores"`);
    await queryRunner.query(
      `DROP TABLE "practice_svc"."attempt_answer_gradings"`,
    );
    await queryRunner.query(
      `DROP TYPE "practice_svc"."attempt_answer_gradings_grader_type_enum"`,
    );
    await queryRunner.query(`DROP TABLE "practice_svc"."attempt_answers"`);
    await queryRunner.query(`DROP TABLE "practice_svc"."attempts"`);
    await queryRunner.query(`DROP TYPE "practice_svc"."attempts_status_enum"`);
  }
}
