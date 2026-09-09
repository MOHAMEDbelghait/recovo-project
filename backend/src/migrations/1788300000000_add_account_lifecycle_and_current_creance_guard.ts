import type { MigrationInterface, QueryRunner } from "typeorm";

export class AddAccountLifecycleAndCurrentCreanceGuard1788300000000 implements MigrationInterface {
  name = "AddAccountLifecycleAndCurrentCreanceGuard1788300000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Database guard: an account may have at most one active créance. Active
    // statuses are PENDING, IN_PROGRESS, PROMISED, DISPUTED, and LEGAL.
    // This unique index is the concurrent-insert guard that complements the
    // runtime active-créance check in the billing import.
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_CREANCE_CURRENT_ACCOUNT" ON "creances" (CASE WHEN "status" IN ('PENDING', 'IN_PROGRESS', 'PROMISED', 'DISPUTED', 'LEGAL') THEN "accountId" ELSE NULL END)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "UQ_CREANCE_CURRENT_ACCOUNT"`);
  }
}
