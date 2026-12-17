import type { MigrationInterface, QueryRunner } from 'typeorm';

export class Authentication1797500000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      ALTER TABLE "users" DROP CONSTRAINT "ck_users_status"
    `);
    await runner.query(`
      ALTER TABLE "users" ADD CONSTRAINT "ck_users_status"
        CHECK ("status" IN ('pending', 'active', 'blocked', 'deleting', 'deleted'))
    `);
    await runner.query(`
      CREATE TABLE "login_attempts" (
        "id" uuid PRIMARY KEY,
        "user_id" uuid NOT NULL,
        "method" varchar NOT NULL,
        "secret_hash" bytea NOT NULL,
        "attempts" smallint NOT NULL DEFAULT 0,
        "last_sent_at" timestamptz NOT NULL,
        "consumed_at" timestamptz,
        "consumed_reason" varchar,
        CONSTRAINT "ck_login_method" CHECK ("method" IN ('otp', 'magic_link')),
        CONSTRAINT "ck_login_consumed" CHECK (
          ("consumed_at" IS NULL AND "consumed_reason" IS NULL)
          OR ("consumed_at" IS NOT NULL AND "consumed_reason" IN (
            'confirmed', 'attempts_exhausted', 'replaced', 'user_inactive'
          ))
        ),
        CONSTRAINT "fk_login_user" FOREIGN KEY ("user_id")
          REFERENCES "users" ("id") ON DELETE CASCADE
      )
    `);
    await runner.query(`
      CREATE UNIQUE INDEX "uq_login_attempt_open"
        ON "login_attempts" ("user_id")
        WHERE "consumed_at" IS NULL
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE "login_attempts"');
    await runner.query(`
      ALTER TABLE "users" DROP CONSTRAINT "ck_users_status"
    `);
    await runner.query(`
      ALTER TABLE "users" ADD CONSTRAINT "ck_users_status"
        CHECK ("status" IN ('pending', 'active'))
    `);
  }
}
