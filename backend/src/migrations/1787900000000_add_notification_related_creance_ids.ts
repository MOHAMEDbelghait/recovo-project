import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Stores the exact créance membership of each daily digest as a JSON array.
 * Existing notifications remain null because their historical membership
 * cannot be reconstructed reliably from live data.
 */
export class AddNotificationRelatedCreanceIds1787900000000 implements MigrationInterface {
    name = "AddNotificationRelatedCreanceIds1787900000000";

    public async up(queryRunner: QueryRunner): Promise<void> {
        const rows = await queryRunner.query(
            `SELECT COUNT(*) AS "count" FROM "USER_TAB_COLUMNS" WHERE "TABLE_NAME" = :1 AND "COLUMN_NAME" = :2`,
            ["notifications", "relatedCreanceIds"],
        ) as Array<{ count: number | string }>;

        if (Number(rows[0]?.count ?? 0) === 0) {
            await queryRunner.query(`ALTER TABLE "notifications" ADD "relatedCreanceIds" clob`);
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        const rows = await queryRunner.query(
            `SELECT COUNT(*) AS "count" FROM "USER_TAB_COLUMNS" WHERE "TABLE_NAME" = :1 AND "COLUMN_NAME" = :2`,
            ["notifications", "relatedCreanceIds"],
        ) as Array<{ count: number | string }>;

        if (Number(rows[0]?.count ?? 0) > 0) {
            await queryRunner.query(`ALTER TABLE "notifications" DROP COLUMN "relatedCreanceIds"`);
        }
    }
}
