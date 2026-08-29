import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Adds `recordsWithoutActiveCreance` to `payment_imports`.
 *
 * A valid Payment row whose Account has no active Creance at import time is
 * still persisted (it is a legitimate confirmed transaction), but the
 * situation is surfaced via this counter so the admin can investigate. Rows
 * counted here are already counted in `recordsImported` — this column is
 * informational, not a failure indicator. Existing rows are backfilled to 0.
 */
export class AddRecordsWithoutActiveCreance1788100000000 implements MigrationInterface {
    name = "AddRecordsWithoutActiveCreance1788100000000";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "payment_imports"
            ADD "recordsWithoutActiveCreance" number DEFAULT 0 NOT NULL
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "payment_imports" DROP COLUMN "recordsWithoutActiveCreance"`);
    }
}
