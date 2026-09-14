import type { MigrationInterface, QueryRunner } from "typeorm";

export class ReconcileCreanceRecoveryVersionColumn1789500000000 implements MigrationInterface {
  name = "ReconcileCreanceRecoveryVersionColumn1789500000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    const columns = await queryRunner.query(
      `SELECT "COLUMN_NAME" AS "columnName" FROM "USER_TAB_COLUMNS" WHERE "TABLE_NAME" = :1 AND "COLUMN_NAME" = :2`,
      ["creances", "recoveryProcessVersionId"],
    ) as Array<{ columnName: string }>;

    if (columns.length === 0) {
      await queryRunner.query(
        `ALTER TABLE "creances" ADD "recoveryProcessVersionId" varchar2(36) NULL`,
      );
    }

    const constraints = await queryRunner.query(
      `SELECT "CONSTRAINT_NAME" AS "constraintName" FROM "USER_CONSTRAINTS" WHERE "CONSTRAINT_NAME" = :1`,
      ["FK_CREANCE_RECOVERY_PROCESS_VERSION"],
    ) as Array<{ constraintName: string }>;
    if (constraints.length === 0) {
      await queryRunner.query(`
        ALTER TABLE "creances"
        ADD CONSTRAINT "FK_CREANCE_RECOVERY_PROCESS_VERSION"
        FOREIGN KEY ("recoveryProcessVersionId") REFERENCES "recovery_process_versions"("id")
      `);
    }

    const indexes = await queryRunner.query(
      `SELECT "INDEX_NAME" AS "indexName" FROM "USER_INDEXES" WHERE "INDEX_NAME" = :1`,
      ["IDX_CREANCE_RECOVERY_PROCESS_VERSION"],
    ) as Array<{ indexName: string }>;
    if (indexes.length === 0) {
      await queryRunner.query(`
        CREATE INDEX "IDX_CREANCE_RECOVERY_PROCESS_VERSION"
        ON "creances" ("recoveryProcessVersionId")
      `);
    }

    const rows = await queryRunner.query(
      `SELECT COUNT(*) AS "count" FROM "creances" WHERE "recoveryProcessVersionId" IS NULL`,
    ) as Array<{ count: number | string }>;
    queryRunner.connection.logger.log(
      "warn",
      `Creance recovery version reconciliation left ${Number(rows[0]?.count ?? 0)} existing rows unassigned; no historical mapping was available, so no recovery version was guessed.`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_CREANCE_RECOVERY_PROCESS_VERSION"`);
    await queryRunner.query(`ALTER TABLE "creances" DROP CONSTRAINT "FK_CREANCE_RECOVERY_PROCESS_VERSION"`);
    await queryRunner.query(`ALTER TABLE "creances" DROP COLUMN "recoveryProcessVersionId"`);
  }
}
