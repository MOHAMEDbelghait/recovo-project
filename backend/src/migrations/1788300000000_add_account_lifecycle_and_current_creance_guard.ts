import type { MigrationInterface, QueryRunner } from "typeorm";

export class AddAccountLifecycleAndCurrentCreanceGuard1788300000000 implements MigrationInterface {
  name = "AddAccountLifecycleAndCurrentCreanceGuard1788300000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "accounts" ADD "status" varchar2(24)`);
    await queryRunner.query(
      `UPDATE "accounts" a SET a."status" = CASE WHEN EXISTS (SELECT 1 FROM "creances" c WHERE c."accountId" = a."id" AND c."status" IN ('PENDING', 'IN_PROGRESS', 'PROMISED', 'DISPUTED', 'LEGAL')) THEN 'DEACTIVATED' ELSE 'ACTIVE' END`,
    );
    await queryRunner.query(
      `ALTER TABLE "accounts" MODIFY "status" DEFAULT 'ACTIVE' NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "accounts" ADD CONSTRAINT "CHK_ACCOUNT_STATUS" CHECK ("status" IN ('ACTIVE', 'ACTIVE_WITH_DEBTS', 'DEACTIVATED'))`,
    );
    await queryRunner.query(`CREATE INDEX "IDX_ACCOUNTS_STATUS" ON "accounts" ("status")`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_CREANCE_CURRENT_ACCOUNT" ON "creances" (CASE WHEN "status" IN ('PENDING', 'IN_PROGRESS', 'PROMISED', 'DISPUTED', 'LEGAL') THEN "accountId" ELSE NULL END)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "UQ_CREANCE_CURRENT_ACCOUNT"`);
    await queryRunner.query(`DROP INDEX "IDX_ACCOUNTS_STATUS"`);
    await queryRunner.query(`ALTER TABLE "accounts" DROP CONSTRAINT "CHK_ACCOUNT_STATUS"`);
    await queryRunner.query(`ALTER TABLE "accounts" DROP COLUMN "status"`);
  }
}
