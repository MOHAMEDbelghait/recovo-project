import type { MigrationInterface, QueryRunner } from "typeorm";

const TRACK_IDS = ["TRACK_A", "TRACK_B", "TRACK_C", "TRACK_D"] as const;

const countValue = (rows: Array<{ count: number | string }>): number =>
    Number(rows[0]?.count ?? 0);

export class AddImmutableCreanceRelanceTrack1787800000000 implements MigrationInterface {
    name = "AddImmutableCreanceRelanceTrack1787800000000";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "creances" ADD "relanceTrackId" varchar2(16)`);

        await queryRunner.query(`
            UPDATE "creances" c
            SET c."relanceTrackId" = CASE
                WHEN c."amount" >= 200000 THEN 'TRACK_A'
                WHEN c."amount" >= 30000 THEN 'TRACK_B'
                WHEN EXISTS (
                    SELECT 1
                    FROM "accounts" a
                    WHERE a."id" = c."accountId"
                      AND TRIM(a."phone") IS NOT NULL
                ) THEN 'TRACK_C'
                ELSE 'TRACK_D'
            END
        `);

        const total = countValue(
            await queryRunner.query(`SELECT COUNT(*) AS "count" FROM "creances"`),
        );
        const counts = Object.fromEntries(
            await Promise.all(
                TRACK_IDS.map(async (trackId) => [
                    trackId,
                    countValue(
                        await queryRunner.query(
                            `SELECT COUNT(*) AS "count" FROM "creances" WHERE "relanceTrackId" = :1`,
                            [trackId],
                        ),
                    ),
                ]),
            ),
        ) as Record<(typeof TRACK_IDS)[number], number>;
        const nullCount = countValue(
            await queryRunner.query(
                `SELECT COUNT(*) AS "count" FROM "creances" WHERE "relanceTrackId" IS NULL`,
            ),
        );
        const invalidCount = countValue(
            await queryRunner.query(`
                SELECT COUNT(*) AS "count"
                FROM "creances"
                WHERE "relanceTrackId" IS NOT NULL
                  AND "relanceTrackId" NOT IN ('TRACK_A', 'TRACK_B', 'TRACK_C', 'TRACK_D')
            `),
        );
        const reconciledTotal = TRACK_IDS.reduce((sum, trackId) => sum + counts[trackId], 0);

        for (const trackId of TRACK_IDS) {
            queryRunner.connection.logger.log("info", `${trackId}: ${counts[trackId]}`);
        }
        queryRunner.connection.logger.log("info", `Total existing Creance rows: ${total}`);
        queryRunner.connection.logger.log("info", `Total backfilled rows: ${reconciledTotal}`);

        if (nullCount !== 0 || invalidCount !== 0 || reconciledTotal !== total) {
            throw new Error(
                `relanceTrackId backfill verification failed: total=${total}, reconciled=${reconciledTotal}, null=${nullCount}, invalid=${invalidCount}`,
            );
        }

        await queryRunner.query(`
            ALTER TABLE "creances"
            ADD CONSTRAINT "CHK_CREANCE_RELANCE_TRACK"
            CHECK ("relanceTrackId" IN ('TRACK_A', 'TRACK_B', 'TRACK_C', 'TRACK_D'))
        `);
        await queryRunner.query(`ALTER TABLE "creances" MODIFY "relanceTrackId" NOT NULL`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "creances" DROP CONSTRAINT "CHK_CREANCE_RELANCE_TRACK"`);
        await queryRunner.query(`ALTER TABLE "creances" DROP COLUMN "relanceTrackId"`);
    }
}
