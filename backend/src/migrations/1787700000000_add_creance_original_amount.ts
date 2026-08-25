import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Adds Creance.originalAmount — a snapshot of `amount` taken once at créance
 * creation, never touched again by billing re-imports, so
 * `originalAmount - amount` can express genuine payment/recovery progress.
 *
 * Added nullable first so existing rows can be backfilled, then made
 * NOT NULL. Existing rows are backfilled with their CURRENT `amount` as a
 * best-effort approximation — there is no historical record of what a
 * pre-existing créance's amount was at its own creation time, so this may
 * understate true payment progress for rows that already had payments
 * applied before this column existed.
 */
export class AddCreanceOriginalAmount1787700000000 implements MigrationInterface {
    name = "AddCreanceOriginalAmount1787700000000";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "creances" ADD "originalAmount" number(12,2)`);
        await queryRunner.query(`UPDATE "creances" SET "originalAmount" = "amount"`);
        await queryRunner.query(`ALTER TABLE "creances" MODIFY "originalAmount" NOT NULL`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "creances" DROP COLUMN "originalAmount"`);
    }
}
