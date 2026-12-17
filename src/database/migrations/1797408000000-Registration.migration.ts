import type { MigrationInterface, QueryRunner } from 'typeorm';

export class Registration1797408000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      CREATE TABLE "users" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "email" varchar(254) NOT NULL,
        "password_hash" text NOT NULL,
        "status" varchar NOT NULL,
        CONSTRAINT "uq_users_email" UNIQUE ("email"),
        CONSTRAINT "ck_users_status" CHECK ("status" IN ('pending', 'active'))
      )
    `);
    await runner.query(`
      CREATE TABLE "registration_attempts" (
        "id" uuid PRIMARY KEY,
        "user_id" uuid NOT NULL,
        "method" varchar NOT NULL,
        "secret_mac" bytea NOT NULL,
        "failed_entries" smallint NOT NULL DEFAULT 0,
        "issued_at" timestamptz NOT NULL,
        CONSTRAINT "uq_registration_user" UNIQUE ("user_id"),
        CONSTRAINT "uq_registration_secret" UNIQUE ("secret_mac"),
        CONSTRAINT "ck_registration_method" CHECK ("method" IN ('otp', 'magic_link')),
        CONSTRAINT "fk_registration_user" FOREIGN KEY ("user_id")
          REFERENCES "users" ("id") ON DELETE CASCADE
      )
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE "registration_attempts"');
    await runner.query('DROP TABLE "users"');
  }
}
