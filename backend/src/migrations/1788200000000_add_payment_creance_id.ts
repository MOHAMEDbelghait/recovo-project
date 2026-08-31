import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Links each Payment to the active Créance that existed at import time.
 * This allows query-time reconciliation of paid/remaining amounts per
 * créance without mutating the Créance entity during payment import.
 *
 * Indexes:
 *   payments.creanceId — "all payments for this créance" reconciliation queries.
 */
export class AddPaymentCreanceId1788200000000 implements MigrationInterface {
  name = "AddPaymentCreanceId1788200000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "payments"
      ADD "creanceId" varchar2(36)
    `);

    await queryRunner.query(`CREATE INDEX "IDX_payments_creanceId" ON "payments" ("creanceId")`);

    await queryRunner.query(`
      ALTER TABLE "payments"
      ADD CONSTRAINT "FK_payments_creanceId"
      FOREIGN KEY ("creanceId") REFERENCES "creances" ("id") ON DELETE SET NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "payments" DROP CONSTRAINT "FK_payments_creanceId"`);
    await queryRunner.query(`DROP INDEX "IDX_payments_creanceId"`);
    await queryRunner.query(`ALTER TABLE "payments" DROP COLUMN "creanceId"`);
  }
}
