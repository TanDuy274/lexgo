import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddNotifications1791808964300 implements MigrationInterface {
  name = 'AddNotifications1791808964300';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "user_svc"."notifications" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "type" character varying(40) NOT NULL, "title" character varying(200) NOT NULL, "body" text, "link" character varying(300), "dedupe_key" character varying(120), "read_at" TIMESTAMP, "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_notifications_id" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "ix_notifications_user_created" ON "user_svc"."notifications"  ("user_id", "created_at") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "ux_notifications_user_dedupe" ON "user_svc"."notifications"  ("user_id", "dedupe_key") WHERE "dedupe_key" IS NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."notifications" ADD CONSTRAINT "FK_notifications_user" FOREIGN KEY ("user_id") REFERENCES "user_svc"."users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user_svc"."notifications" DROP CONSTRAINT "FK_notifications_user"`,
    );
    await queryRunner.query(
      `DROP INDEX "user_svc"."ux_notifications_user_dedupe"`,
    );
    await queryRunner.query(
      `DROP INDEX "user_svc"."ix_notifications_user_created"`,
    );
    await queryRunner.query(`DROP TABLE "user_svc"."notifications"`);
  }
}
