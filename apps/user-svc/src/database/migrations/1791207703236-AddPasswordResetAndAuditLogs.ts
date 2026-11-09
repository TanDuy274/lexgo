import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPasswordResetAndAuditLogs1791207703236 implements MigrationInterface {
  name = 'AddPasswordResetAndAuditLogs1791207703236';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "user_svc"."audit_logs" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "actor_id" uuid, "actor_username" character varying(100), "actor_roles" text array NOT NULL DEFAULT '{}', "action" character varying(200) NOT NULL, "service" character varying(30) NOT NULL, "method" character varying(10) NOT NULL, "path" character varying(500) NOT NULL, "resource_id" character varying(100), "status_code" integer NOT NULL, "detail" jsonb NOT NULL DEFAULT '{}', "ip" character varying(64), "user_agent" character varying(300), "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_1bb179d048bbc581caa3b013439" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "ix_audit_logs_actor" ON "user_svc"."audit_logs"  ("actor_id", "created_at") `,
    );
    await queryRunner.query(
      `CREATE INDEX "ix_audit_logs_created_at" ON "user_svc"."audit_logs"  ("created_at") `,
    );
    await queryRunner.query(
      `CREATE TABLE "user_svc"."password_reset_tokens" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "token_hash" character varying NOT NULL, "expires_at" TIMESTAMP NOT NULL, "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_91185d86d5d7557b19abbb2868b" UNIQUE ("token_hash"), CONSTRAINT "PK_d16bebd73e844c48bca50ff8d3d" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."password_reset_tokens" ADD CONSTRAINT "FK_52ac39dd8a28730c63aeb428c9c" FOREIGN KEY ("user_id") REFERENCES "user_svc"."users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user_svc"."password_reset_tokens" DROP CONSTRAINT "FK_52ac39dd8a28730c63aeb428c9c"`,
    );
    await queryRunner.query(`DROP TABLE "user_svc"."password_reset_tokens"`);
    await queryRunner.query(`DROP INDEX "user_svc"."ix_audit_logs_created_at"`);
    await queryRunner.query(`DROP INDEX "user_svc"."ix_audit_logs_actor"`);
    await queryRunner.query(`DROP TABLE "user_svc"."audit_logs"`);
  }
}
