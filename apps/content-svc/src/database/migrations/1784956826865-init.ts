import { MigrationInterface, QueryRunner } from 'typeorm';

export class Init1784956826865 implements MigrationInterface {
  name = 'Init1784956826865';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "content_svc"."exams" ("id" SERIAL NOT NULL, "code" character varying(20) NOT NULL, "name" character varying(100) NOT NULL, "language" character varying(10) NOT NULL, "scoring_scale" character varying(50), CONSTRAINT "UQ_7ecd08a5f9e0d003a69791cf20b" UNIQUE ("code"), CONSTRAINT "PK_b43159ee3efa440952794b4f53e" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "content_svc"."parts" ("id" SERIAL NOT NULL, "code" character varying(20) NOT NULL, "name" character varying(100) NOT NULL, "skill" character varying(20) NOT NULL, "exam_id" integer, CONSTRAINT "UQ_8a13c3c1ee0841879b04505cce5" UNIQUE ("exam_id", "code"), CONSTRAINT "PK_daa5595bb8933f49ac00c9ebc79" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "content_svc"."question_types" ("id" SERIAL NOT NULL, "code" character varying(30) NOT NULL, "name" character varying(100) NOT NULL, CONSTRAINT "UQ_e5d09e90637c45cf6644e1aead8" UNIQUE ("code"), CONSTRAINT "PK_6351ae77232205c3ee112cfb7f6" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "content_svc"."passage_types" ("id" SERIAL NOT NULL, "code" character varying(50) NOT NULL, "name" character varying(100) NOT NULL, "applicable_parts" integer array, CONSTRAINT "UQ_b34be532c276ea532d5d44ccccd" UNIQUE ("code"), CONSTRAINT "PK_099f531bae4a2ddf07bec3ef8da" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "content_svc"."passages" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "content" text, "audio_url" text, "transcript" text, "image_url" text, "part_id" integer, "type_id" integer, CONSTRAINT "PK_5f625d72252d22b1826b4ac79cf" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "content_svc"."grammar_topics_review_status_enum" AS ENUM('pending', 'approved', 'rejected')`,
    );
    await queryRunner.query(
      `CREATE TABLE "content_svc"."grammar_topics" ("id" SERIAL NOT NULL, "code" character varying(50) NOT NULL, "name" character varying(100) NOT NULL, "language" character varying(10) NOT NULL DEFAULT 'en', "review_status" "content_svc"."grammar_topics_review_status_enum" NOT NULL DEFAULT 'approved', "created_at" TIMESTAMP NOT NULL DEFAULT now(), "parent_id" integer, CONSTRAINT "UQ_265152993e80cc58445367048e0" UNIQUE ("code"), CONSTRAINT "PK_ecaf2e5fdb7b1ba5d216d030d83" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "content_svc"."vocab_topics_review_status_enum" AS ENUM('pending', 'approved', 'rejected')`,
    );
    await queryRunner.query(
      `CREATE TABLE "content_svc"."vocab_topics" ("id" SERIAL NOT NULL, "code" character varying(50) NOT NULL, "name" character varying(100) NOT NULL, "language" character varying(10) NOT NULL DEFAULT 'en', "review_status" "content_svc"."vocab_topics_review_status_enum" NOT NULL DEFAULT 'approved', "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_55e5fde684d31c20f4c1455556b" UNIQUE ("code"), CONSTRAINT "PK_c1febdfdca89bafe1e98a8db36b" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "content_svc"."question_formats" ("id" SERIAL NOT NULL, "code" character varying(50) NOT NULL, "name" character varying(150) NOT NULL, "description" text, "part_id" integer, CONSTRAINT "UQ_a6482c09ddd5ea008aa74fb5a51" UNIQUE ("code"), CONSTRAINT "PK_2f3598c9cf33f8527c0e0695ada" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "content_svc"."vocabulary_review_status_enum" AS ENUM('pending', 'approved', 'rejected')`,
    );
    await queryRunner.query(
      `CREATE TABLE "content_svc"."vocabulary" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "word" character varying(100) NOT NULL, "language" character varying(10) NOT NULL DEFAULT 'en', "part_of_speech" character varying(20), "pronunciation" character varying(100), "audio_url" text, "meaning_vi" text, "meaning_en" text, "example_sentence" text, "difficulty" character varying(20), "is_ai_generated" boolean NOT NULL DEFAULT false, "review_status" "content_svc"."vocabulary_review_status_enum" NOT NULL DEFAULT 'approved', "embedding" vector(1536), "created_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, "topic_id" integer, CONSTRAINT "PK_65dbd74f76cee79778299a2a21b" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "content_svc"."questions_review_status_enum" AS ENUM('pending', 'approved', 'rejected')`,
    );
    await queryRunner.query(
      `CREATE TABLE "content_svc"."questions" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "content" text NOT NULL, "audio_url" text, "difficulty" character varying(20), "explanation" text, "current_version_no" integer NOT NULL DEFAULT '1', "is_ai_generated" boolean NOT NULL DEFAULT false, "review_status" "content_svc"."questions_review_status_enum" NOT NULL DEFAULT 'pending', "reviewed_by" uuid, "embedding" vector(1536), "created_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, "passage_id" uuid, "part_id" integer, "question_type_id" integer, CONSTRAINT "PK_08a6d4b0f49ff300bf3a0ca60ac" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "content_svc"."choices" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "label" character varying(1) NOT NULL, "content" text NOT NULL, "is_correct" boolean NOT NULL DEFAULT false, "question_id" uuid, CONSTRAINT "PK_148c5eb882356807bc188a826c3" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "content_svc"."question_revisions" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "version_no" integer NOT NULL, "content" text NOT NULL, "audio_url" text, "explanation" text, "choices_snapshot" jsonb, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "created_by" uuid, "question_id" uuid, CONSTRAINT "UQ_7e1d9349d03ac5882ae958bce6b" UNIQUE ("question_id", "version_no"), CONSTRAINT "PK_ea234e255d05fb7544375e67960" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "content_svc"."tests_status_enum" AS ENUM('draft', 'published', 'archived')`,
    );
    await queryRunner.query(
      `CREATE TABLE "content_svc"."tests" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "exam_id" integer NOT NULL, "title" character varying(255) NOT NULL, "type" character varying(20) NOT NULL, "total_questions" integer, "duration_minutes" integer, "is_ai_generated" boolean NOT NULL DEFAULT false, "status" "content_svc"."tests_status_enum" NOT NULL DEFAULT 'draft', "created_by" uuid, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, CONSTRAINT "PK_4301ca51edf839623386860aed2" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "content_svc"."user_vocabulary_progress_mastery_level_enum" AS ENUM('new', 'learning', 'reviewing', 'mastered')`,
    );
    await queryRunner.query(
      `CREATE TABLE "content_svc"."user_vocabulary_progress" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "mastery_level" "content_svc"."user_vocabulary_progress_mastery_level_enum" NOT NULL DEFAULT 'new', "correct_count" integer NOT NULL DEFAULT '0', "wrong_count" integer NOT NULL DEFAULT '0', "next_review_at" TIMESTAMP, "last_reviewed_at" TIMESTAMP, "vocabulary_id" uuid, CONSTRAINT "UQ_1e4407fd8071b257b354643bd58" UNIQUE ("user_id", "vocabulary_id"), CONSTRAINT "PK_1a8ca2862526c9ec009b65e499c" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "content_svc"."vocabulary_sets" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(255) NOT NULL, "description" text, "created_by" uuid, CONSTRAINT "PK_a457bfe9131d0ac2948b1b92109" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "content_svc"."question_grammar_topics" ("question_id" uuid NOT NULL, "topic_id" integer NOT NULL, CONSTRAINT "PK_c1cdb33a0ffa80f037685d477d5" PRIMARY KEY ("question_id", "topic_id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_77459b27a0b79b1069d98bb880" ON "content_svc"."question_grammar_topics"  ("question_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_1e976fda8a53b4ab8328acee1e" ON "content_svc"."question_grammar_topics"  ("topic_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "content_svc"."question_vocab_topics" ("question_id" uuid NOT NULL, "topic_id" integer NOT NULL, CONSTRAINT "PK_09427e1fdcd12cab45a6041429f" PRIMARY KEY ("question_id", "topic_id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_0e1ca71b3181dc9a569b0186dd" ON "content_svc"."question_vocab_topics"  ("question_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_d948612d1cefae7faa6453a538" ON "content_svc"."question_vocab_topics"  ("topic_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "content_svc"."question_question_formats" ("question_id" uuid NOT NULL, "format_id" integer NOT NULL, CONSTRAINT "PK_6e56b998f8d76ea137e4c46b5f2" PRIMARY KEY ("question_id", "format_id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_1cb1b43d191a5c77c64c5b248c" ON "content_svc"."question_question_formats"  ("question_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_c9d9c3061baa8d5cd83da902be" ON "content_svc"."question_question_formats"  ("format_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "content_svc"."question_vocabulary" ("question_id" uuid NOT NULL, "vocabulary_id" uuid NOT NULL, CONSTRAINT "PK_14e5e692968967eafaaf0b17128" PRIMARY KEY ("question_id", "vocabulary_id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_6c05f7b0e782e7af9c4f7efc8e" ON "content_svc"."question_vocabulary"  ("question_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_7e18c1a5fa5abc3b96c7ec4cb9" ON "content_svc"."question_vocabulary"  ("vocabulary_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "content_svc"."test_questions" ("test_id" uuid NOT NULL, "question_id" uuid NOT NULL, CONSTRAINT "PK_ef14d37b8a5f704da72213791de" PRIMARY KEY ("test_id", "question_id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_5badfac5ec550e555213ad2e5b" ON "content_svc"."test_questions"  ("test_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_275f99133c07faa04deeda6e48" ON "content_svc"."test_questions"  ("question_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "content_svc"."vocabulary_set_items" ("set_id" uuid NOT NULL, "vocabulary_id" uuid NOT NULL, CONSTRAINT "PK_387bddc0efa4d8f8cef221aa5ed" PRIMARY KEY ("set_id", "vocabulary_id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_5a51369a3912c67ff0d95ea19b" ON "content_svc"."vocabulary_set_items"  ("set_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_d2044e19ea4b44e204f5eb1792" ON "content_svc"."vocabulary_set_items"  ("vocabulary_id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."parts" ADD CONSTRAINT "FK_741ad0412b4d28d5c172fa0f555" FOREIGN KEY ("exam_id") REFERENCES "content_svc"."exams"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."passages" ADD CONSTRAINT "FK_48fb350b4a2fb51bd954002ea7c" FOREIGN KEY ("part_id") REFERENCES "content_svc"."parts"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."passages" ADD CONSTRAINT "FK_eb4be5a861063b2c93fe986bbc4" FOREIGN KEY ("type_id") REFERENCES "content_svc"."passage_types"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."grammar_topics" ADD CONSTRAINT "FK_227239c86958c4189943c98202f" FOREIGN KEY ("parent_id") REFERENCES "content_svc"."grammar_topics"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."question_formats" ADD CONSTRAINT "FK_3fb888271d9fe312c7f444b9914" FOREIGN KEY ("part_id") REFERENCES "content_svc"."parts"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."vocabulary" ADD CONSTRAINT "FK_aef96ca5f37fce2b8693eccf24a" FOREIGN KEY ("topic_id") REFERENCES "content_svc"."vocab_topics"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."questions" ADD CONSTRAINT "FK_71de478c6bb3635a98680f68037" FOREIGN KEY ("passage_id") REFERENCES "content_svc"."passages"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."questions" ADD CONSTRAINT "FK_36cead6eed9842f1501e34e371b" FOREIGN KEY ("part_id") REFERENCES "content_svc"."parts"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."questions" ADD CONSTRAINT "FK_833c9f88f4b33c2557c5f0aa4c3" FOREIGN KEY ("question_type_id") REFERENCES "content_svc"."question_types"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."choices" ADD CONSTRAINT "FK_dfae910f5d297b8f56206f08bd9" FOREIGN KEY ("question_id") REFERENCES "content_svc"."questions"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."question_revisions" ADD CONSTRAINT "FK_f7ccbad0f1a856eeec2d68cc32e" FOREIGN KEY ("question_id") REFERENCES "content_svc"."questions"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."user_vocabulary_progress" ADD CONSTRAINT "FK_96188b677e634541bf8545cac9e" FOREIGN KEY ("vocabulary_id") REFERENCES "content_svc"."vocabulary"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."question_grammar_topics" ADD CONSTRAINT "FK_77459b27a0b79b1069d98bb8804" FOREIGN KEY ("question_id") REFERENCES "content_svc"."questions"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."question_grammar_topics" ADD CONSTRAINT "FK_1e976fda8a53b4ab8328acee1ef" FOREIGN KEY ("topic_id") REFERENCES "content_svc"."grammar_topics"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."question_vocab_topics" ADD CONSTRAINT "FK_0e1ca71b3181dc9a569b0186ddd" FOREIGN KEY ("question_id") REFERENCES "content_svc"."questions"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."question_vocab_topics" ADD CONSTRAINT "FK_d948612d1cefae7faa6453a538a" FOREIGN KEY ("topic_id") REFERENCES "content_svc"."vocab_topics"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."question_question_formats" ADD CONSTRAINT "FK_1cb1b43d191a5c77c64c5b248cb" FOREIGN KEY ("question_id") REFERENCES "content_svc"."questions"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."question_question_formats" ADD CONSTRAINT "FK_c9d9c3061baa8d5cd83da902beb" FOREIGN KEY ("format_id") REFERENCES "content_svc"."question_formats"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."question_vocabulary" ADD CONSTRAINT "FK_6c05f7b0e782e7af9c4f7efc8e7" FOREIGN KEY ("question_id") REFERENCES "content_svc"."questions"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."question_vocabulary" ADD CONSTRAINT "FK_7e18c1a5fa5abc3b96c7ec4cb9d" FOREIGN KEY ("vocabulary_id") REFERENCES "content_svc"."vocabulary"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."test_questions" ADD CONSTRAINT "FK_5badfac5ec550e555213ad2e5bc" FOREIGN KEY ("test_id") REFERENCES "content_svc"."tests"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."test_questions" ADD CONSTRAINT "FK_275f99133c07faa04deeda6e489" FOREIGN KEY ("question_id") REFERENCES "content_svc"."questions"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."vocabulary_set_items" ADD CONSTRAINT "FK_5a51369a3912c67ff0d95ea19b9" FOREIGN KEY ("set_id") REFERENCES "content_svc"."vocabulary_sets"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."vocabulary_set_items" ADD CONSTRAINT "FK_d2044e19ea4b44e204f5eb17925" FOREIGN KEY ("vocabulary_id") REFERENCES "content_svc"."vocabulary"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "content_svc"."vocabulary_set_items" DROP CONSTRAINT "FK_d2044e19ea4b44e204f5eb17925"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."vocabulary_set_items" DROP CONSTRAINT "FK_5a51369a3912c67ff0d95ea19b9"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."test_questions" DROP CONSTRAINT "FK_275f99133c07faa04deeda6e489"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."test_questions" DROP CONSTRAINT "FK_5badfac5ec550e555213ad2e5bc"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."question_vocabulary" DROP CONSTRAINT "FK_7e18c1a5fa5abc3b96c7ec4cb9d"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."question_vocabulary" DROP CONSTRAINT "FK_6c05f7b0e782e7af9c4f7efc8e7"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."question_question_formats" DROP CONSTRAINT "FK_c9d9c3061baa8d5cd83da902beb"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."question_question_formats" DROP CONSTRAINT "FK_1cb1b43d191a5c77c64c5b248cb"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."question_vocab_topics" DROP CONSTRAINT "FK_d948612d1cefae7faa6453a538a"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."question_vocab_topics" DROP CONSTRAINT "FK_0e1ca71b3181dc9a569b0186ddd"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."question_grammar_topics" DROP CONSTRAINT "FK_1e976fda8a53b4ab8328acee1ef"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."question_grammar_topics" DROP CONSTRAINT "FK_77459b27a0b79b1069d98bb8804"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."user_vocabulary_progress" DROP CONSTRAINT "FK_96188b677e634541bf8545cac9e"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."question_revisions" DROP CONSTRAINT "FK_f7ccbad0f1a856eeec2d68cc32e"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."choices" DROP CONSTRAINT "FK_dfae910f5d297b8f56206f08bd9"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."questions" DROP CONSTRAINT "FK_833c9f88f4b33c2557c5f0aa4c3"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."questions" DROP CONSTRAINT "FK_36cead6eed9842f1501e34e371b"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."questions" DROP CONSTRAINT "FK_71de478c6bb3635a98680f68037"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."vocabulary" DROP CONSTRAINT "FK_aef96ca5f37fce2b8693eccf24a"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."question_formats" DROP CONSTRAINT "FK_3fb888271d9fe312c7f444b9914"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."grammar_topics" DROP CONSTRAINT "FK_227239c86958c4189943c98202f"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."passages" DROP CONSTRAINT "FK_eb4be5a861063b2c93fe986bbc4"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."passages" DROP CONSTRAINT "FK_48fb350b4a2fb51bd954002ea7c"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."parts" DROP CONSTRAINT "FK_741ad0412b4d28d5c172fa0f555"`,
    );
    await queryRunner.query(
      `DROP INDEX "content_svc"."IDX_d2044e19ea4b44e204f5eb1792"`,
    );
    await queryRunner.query(
      `DROP INDEX "content_svc"."IDX_5a51369a3912c67ff0d95ea19b"`,
    );
    await queryRunner.query(`DROP TABLE "content_svc"."vocabulary_set_items"`);
    await queryRunner.query(
      `DROP INDEX "content_svc"."IDX_275f99133c07faa04deeda6e48"`,
    );
    await queryRunner.query(
      `DROP INDEX "content_svc"."IDX_5badfac5ec550e555213ad2e5b"`,
    );
    await queryRunner.query(`DROP TABLE "content_svc"."test_questions"`);
    await queryRunner.query(
      `DROP INDEX "content_svc"."IDX_7e18c1a5fa5abc3b96c7ec4cb9"`,
    );
    await queryRunner.query(
      `DROP INDEX "content_svc"."IDX_6c05f7b0e782e7af9c4f7efc8e"`,
    );
    await queryRunner.query(`DROP TABLE "content_svc"."question_vocabulary"`);
    await queryRunner.query(
      `DROP INDEX "content_svc"."IDX_c9d9c3061baa8d5cd83da902be"`,
    );
    await queryRunner.query(
      `DROP INDEX "content_svc"."IDX_1cb1b43d191a5c77c64c5b248c"`,
    );
    await queryRunner.query(
      `DROP TABLE "content_svc"."question_question_formats"`,
    );
    await queryRunner.query(
      `DROP INDEX "content_svc"."IDX_d948612d1cefae7faa6453a538"`,
    );
    await queryRunner.query(
      `DROP INDEX "content_svc"."IDX_0e1ca71b3181dc9a569b0186dd"`,
    );
    await queryRunner.query(`DROP TABLE "content_svc"."question_vocab_topics"`);
    await queryRunner.query(
      `DROP INDEX "content_svc"."IDX_1e976fda8a53b4ab8328acee1e"`,
    );
    await queryRunner.query(
      `DROP INDEX "content_svc"."IDX_77459b27a0b79b1069d98bb880"`,
    );
    await queryRunner.query(
      `DROP TABLE "content_svc"."question_grammar_topics"`,
    );
    await queryRunner.query(`DROP TABLE "content_svc"."vocabulary_sets"`);
    await queryRunner.query(
      `DROP TABLE "content_svc"."user_vocabulary_progress"`,
    );
    await queryRunner.query(
      `DROP TYPE "content_svc"."user_vocabulary_progress_mastery_level_enum"`,
    );
    await queryRunner.query(`DROP TABLE "content_svc"."tests"`);
    await queryRunner.query(`DROP TYPE "content_svc"."tests_status_enum"`);
    await queryRunner.query(`DROP TABLE "content_svc"."question_revisions"`);
    await queryRunner.query(`DROP TABLE "content_svc"."choices"`);
    await queryRunner.query(`DROP TABLE "content_svc"."questions"`);
    await queryRunner.query(
      `DROP TYPE "content_svc"."questions_review_status_enum"`,
    );
    await queryRunner.query(`DROP TABLE "content_svc"."vocabulary"`);
    await queryRunner.query(
      `DROP TYPE "content_svc"."vocabulary_review_status_enum"`,
    );
    await queryRunner.query(`DROP TABLE "content_svc"."question_formats"`);
    await queryRunner.query(`DROP TABLE "content_svc"."vocab_topics"`);
    await queryRunner.query(
      `DROP TYPE "content_svc"."vocab_topics_review_status_enum"`,
    );
    await queryRunner.query(`DROP TABLE "content_svc"."grammar_topics"`);
    await queryRunner.query(
      `DROP TYPE "content_svc"."grammar_topics_review_status_enum"`,
    );
    await queryRunner.query(`DROP TABLE "content_svc"."passages"`);
    await queryRunner.query(`DROP TABLE "content_svc"."passage_types"`);
    await queryRunner.query(`DROP TABLE "content_svc"."question_types"`);
    await queryRunner.query(`DROP TABLE "content_svc"."parts"`);
    await queryRunner.query(`DROP TABLE "content_svc"."exams"`);
  }
}
