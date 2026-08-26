import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Oracle can retain a hidden unused column after changing a populated column
 * from nullable to NOT NULL. TypeORM's Oracle schema reader mistakes that
 * internal artifact for a live removed column and attempts to drop it again
 * during development synchronization, which fails with ORA-12999.
 */
export class CleanupCreanceUnusedColumns1787800000001 implements MigrationInterface {
    name = "CleanupCreanceUnusedColumns1787800000001";

    public async up(queryRunner: QueryRunner): Promise<void> {
        const rows = await queryRunner.query(
            `SELECT "COUNT" AS "count" FROM "USER_UNUSED_COL_TABS" WHERE "TABLE_NAME" = :1`,
            ["creances"],
        ) as Array<{ count: number | string }>;

        if (Number(rows[0]?.count ?? 0) > 0) {
            await queryRunner.query(`ALTER TABLE "creances" DROP UNUSED COLUMNS`);
        }
    }

    public async down(): Promise<void> {
        // Oracle unused columns contain no recoverable application data.
    }
}
