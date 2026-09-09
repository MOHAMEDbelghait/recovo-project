import type { MigrationInterface, QueryRunner } from "typeorm";

export class RemoveAccountStatus1788310000000 implements MigrationInterface {
  name = "RemoveAccountStatus1788310000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_ACCOUNTS_STATUS"`);
    await queryRunner.query(`ALTER TABLE "accounts" DROP CONSTRAINT "CHK_ACCOUNT_STATUS"`);
    await queryRunner.query(`ALTER TABLE "accounts" DROP COLUMN "status"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "accounts" ADD "status" varchar2(24)`);
    await queryRunner.query(
      `ALTER TABLE "accounts" MODIFY "status" DEFAULT 'ACTIVE' NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "accounts" ADD CONSTRAINT "CHK_ACCOUNT_STATUS" CHECK ("status" IN ('ACTIVE', 'ACTIVE_WITH_DEBTS', 'DEACTIVATED'))`,
    );
    await queryRunner.query(`CREATE INDEX "IDX_ACCOUNTS_STATUS" ON "accounts" ("status")`);
  }
}
