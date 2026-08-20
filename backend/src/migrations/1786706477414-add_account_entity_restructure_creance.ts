import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Restructure the billing model from 2-tier (Client ──< Creance) to 3-tier
 * (Client ──< Account ──< Creance).
 *
 * - Introduces the `accounts` table (per-custcode grouping layer).
 * - Moves custcode + all raw billing reference columns from `creances` to
 *   `accounts` (they were identical across every créance of the same custcode).
 * - Replaces Creance.clientId with Creance.accountId (Client is now reached
 *   via Account.clientId).
 * - Renames Creance.referenceBL → Creance.reference (display-only, NOT a
 *   business key — see the entity column comment).
 *
 * DATA MIGRATION (not just schema):
 * For each distinct (clientId, custcode) currently on `creances`, one
 * `accounts` row is created carrying over the client + raw billing fields,
 * and each `creances` row's new `accountId` is pointed at its matching account.
 * `referenceBL` values are copied into the new `reference` column before the
 * old column is dropped.
 *
 * !!! ASSUMES LOCAL/DEV DATA VOLUMES !!!
 * The data-movement SQL below (INSERT ... SELECT ... GROUP BY, MERGE) is
 * correct but has not been tuned for large tables. It is appropriate for the
 * local mock-import dataset (hundreds of rows). Before ever running this
 * against a populated shared/staging/production database, revisit:
 *   - The INSERT ... SELECT ... GROUP BY may need batching for large creances.
 *   - The MERGE used to backfill accountId scans the full creances table.
 *   - Consider creating accounts in a separate pre-migration step and
 *     validating counts before dropping the old columns.
 *
 * Generated via `migration:generate` then restructured by hand to keep the
 * data-movement steps between the nullable-add and the NOT NULL/drop steps
 * (the raw generator dropped the source columns before the backfill could
 * run, which would have lost all moved data).
 */
export class AddAccountEntityRestructureCreance1786706477414 implements MigrationInterface {
    name = 'AddAccountEntityRestructureCreance1786706477414'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // --- 1. Drop the old creances → clients FK + its index (no data loss) ---
        await queryRunner.query(`ALTER TABLE "creances" DROP CONSTRAINT "FK_7ca1606b9e4f815d041b978cc47"`);
        await queryRunner.query(`DROP INDEX "IDX_7ca1606b9e4f815d041b978cc4"`);

        // --- 2. Create the accounts table (empty) ---
        await queryRunner.query(`CREATE TABLE "accounts" ("id" varchar2(36), "clientId" varchar2(36) NOT NULL, "custcode" varchar2(128) NOT NULL, "commercialCode" varchar2(64), "csGroup" varchar2(64), "accountActiveDate" date, "accountSnapshotDeactDate" date, "totalFactureRaw" number(12,2), "totalFactureDp" number(12,2), "totalFactureCo" number(12,2), "paidInvoiceCount" number, "totalGcRaw" number(12,2), "createdAt" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL, "updatedAt" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL, CONSTRAINT "UQ_71e7495583fb580f388c82759af" UNIQUE ("custcode"), CONSTRAINT "PK_5a7a02c20412299d198e097a8fe" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_6a3c5c035edddf70c1f8bb75f9" ON "accounts" ("clientId")`);

        // --- 3. Add new creances columns as NULLABLE first so existing rows ---
        // ---    can be backfilled before the NOT NULL + FK constraints.     ---
        await queryRunner.query(`ALTER TABLE "creances" ADD "accountId" varchar2(36)`);
        await queryRunner.query(`ALTER TABLE "creances" ADD "reference" varchar2(500)`);
        await queryRunner.query(`CREATE INDEX "IDX_099e7bbb1a294ec1dad49b4235" ON "creances" ("accountId")`);

        // --- 4. DATA MIGRATION: copy referenceBL → reference on existing rows ---
        await queryRunner.query(`UPDATE "creances" SET "reference" = "referenceBL"`);

        // --- 5. DATA MIGRATION: create one account per distinct (clientId, custcode) ---
        // MAX(...) collapses the (today: exactly one) créance per custcode into a
        // single representative row of values. If multiple créances ever share a
        // custcode, the raw fields are identical across them by design, so MAX is
        // a safe pick. SYS_GUID() generates the UUID primary key.
        await queryRunner.query(`
            INSERT INTO "accounts" (
                "id", "clientId", "custcode",
                "commercialCode", "csGroup",
                "accountActiveDate", "accountSnapshotDeactDate",
                "totalFactureRaw", "totalFactureDp", "totalFactureCo",
                "paidInvoiceCount", "totalGcRaw",
                "createdAt", "updatedAt"
            )
            SELECT
                SYS_GUID(),
                "clientId",
                "custcode",
                MAX("commercialCode"),
                MAX("csGroup"),
                MAX("accountActiveDate"),
                MAX("accountSnapshotDeactDate"),
                MAX("totalFactureRaw"),
                MAX("totalFactureDp"),
                MAX("totalFactureCo"),
                MAX("paidInvoiceCount"),
                MAX("totalGcRaw"),
                SYSTIMESTAMP,
                SYSTIMESTAMP
            FROM "creances"
            GROUP BY "clientId", "custcode"
        `);

        // --- 6. DATA MIGRATION: point each creance at its new account ---
        await queryRunner.query(`
            MERGE INTO "creances" cr
            USING "accounts" a
            ON (cr."custcode" = a."custcode" AND cr."clientId" = a."clientId")
            WHEN MATCHED THEN UPDATE SET cr."accountId" = a."id"
        `);

        // --- 7. Make accountId NOT NULL now that every row is populated ---
        await queryRunner.query(`ALTER TABLE "creances" MODIFY "accountId" NOT NULL`);

        // --- 8. Add the foreign keys (accounts → clients, creances → accounts) ---
        await queryRunner.query(`ALTER TABLE "accounts" ADD CONSTRAINT "FK_6a3c5c035edddf70c1f8bb75f97" FOREIGN KEY ("clientId") REFERENCES "clients" ("id") ON DELETE CASCADE`);
        await queryRunner.query(`ALTER TABLE "creances" ADD CONSTRAINT "FK_099e7bbb1a294ec1dad49b42355" FOREIGN KEY ("accountId") REFERENCES "accounts" ("id") ON DELETE CASCADE`);

        // --- 9. Drop the moved columns + the old custcode unique constraint ---
        // ---    from creances (data is now on accounts / reference).        ---
        await queryRunner.query(`ALTER TABLE "creances" DROP COLUMN "commercialCode"`);
        await queryRunner.query(`ALTER TABLE "creances" DROP COLUMN "csGroup"`);
        await queryRunner.query(`ALTER TABLE "creances" DROP COLUMN "accountSnapshotDeactDate"`);
        await queryRunner.query(`ALTER TABLE "creances" DROP COLUMN "referenceBL"`);
        await queryRunner.query(`ALTER TABLE "creances" DROP COLUMN "totalFactureRaw"`);
        await queryRunner.query(`ALTER TABLE "creances" DROP COLUMN "totalFactureDp"`);
        await queryRunner.query(`ALTER TABLE "creances" DROP COLUMN "totalFactureCo"`);
        await queryRunner.query(`ALTER TABLE "creances" DROP COLUMN "paidInvoiceCount"`);
        await queryRunner.query(`ALTER TABLE "creances" DROP COLUMN "totalGcRaw"`);
        await queryRunner.query(`ALTER TABLE "creances" DROP COLUMN "accountActiveDate"`);
        await queryRunner.query(`ALTER TABLE "creances" DROP COLUMN "clientId"`);
        await queryRunner.query(`ALTER TABLE "creances" DROP CONSTRAINT "UQ_69b854ba1cadcb88923483e5fac"`);
        await queryRunner.query(`ALTER TABLE "creances" DROP COLUMN "custcode"`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        // Reverse the data movement: re-add the old columns (nullable first),
        // backfill them from accounts / reference, restore NOT NULL + unique +
        // FK constraints, then drop the new columns and the accounts table.

        // --- 1. Re-add the dropped creances columns as nullable ---
        await queryRunner.query(`ALTER TABLE "creances" ADD "custcode" varchar2(128)`);
        await queryRunner.query(`ALTER TABLE "creances" ADD "clientId" varchar2(36)`);
        await queryRunner.query(`ALTER TABLE "creances" ADD "accountActiveDate" date`);
        await queryRunner.query(`ALTER TABLE "creances" ADD "accountSnapshotDeactDate" date`);
        await queryRunner.query(`ALTER TABLE "creances" ADD "commercialCode" varchar2(64)`);
        await queryRunner.query(`ALTER TABLE "creances" ADD "csGroup" varchar2(64)`);
        await queryRunner.query(`ALTER TABLE "creances" ADD "totalFactureRaw" number(12,2)`);
        await queryRunner.query(`ALTER TABLE "creances" ADD "totalFactureDp" number(12,2)`);
        await queryRunner.query(`ALTER TABLE "creances" ADD "totalFactureCo" number(12,2)`);
        await queryRunner.query(`ALTER TABLE "creances" ADD "paidInvoiceCount" number`);
        await queryRunner.query(`ALTER TABLE "creances" ADD "totalGcRaw" number(12,2)`);
        await queryRunner.query(`ALTER TABLE "creances" ADD "referenceBL" varchar2(500)`);

        // --- 2. Backfill moved columns from accounts, and reference → referenceBL ---
        await queryRunner.query(`
            MERGE INTO "creances" cr
            USING "accounts" a
            ON (cr."accountId" = a."id")
            WHEN MATCHED THEN UPDATE SET
                cr."custcode" = a."custcode",
                cr."clientId" = a."clientId",
                cr."accountActiveDate" = a."accountActiveDate",
                cr."accountSnapshotDeactDate" = a."accountSnapshotDeactDate",
                cr."commercialCode" = a."commercialCode",
                cr."csGroup" = a."csGroup",
                cr."totalFactureRaw" = a."totalFactureRaw",
                cr."totalFactureDp" = a."totalFactureDp",
                cr."totalFactureCo" = a."totalFactureCo",
                cr."paidInvoiceCount" = a."paidInvoiceCount",
                cr."totalGcRaw" = a."totalGcRaw"
        `);
        await queryRunner.query(`UPDATE "creances" SET "referenceBL" = "reference"`);

        // --- 3. Restore NOT NULL + unique + FK on the old columns ---
        await queryRunner.query(`ALTER TABLE "creances" MODIFY "custcode" NOT NULL`);
        await queryRunner.query(`ALTER TABLE "creances" MODIFY "clientId" NOT NULL`);
        await queryRunner.query(`ALTER TABLE "creances" ADD CONSTRAINT "UQ_69b854ba1cadcb88923483e5fac" UNIQUE ("custcode")`);
        await queryRunner.query(`CREATE INDEX "IDX_7ca1606b9e4f815d041b978cc4" ON "creances" ("clientId")`);
        await queryRunner.query(`ALTER TABLE "creances" ADD CONSTRAINT "FK_7ca1606b9e4f815d041b978cc47" FOREIGN KEY ("clientId") REFERENCES "clients" ("id") ON DELETE CASCADE`);

        // --- 4. Drop the new creances columns + FK + index ---
        await queryRunner.query(`ALTER TABLE "creances" DROP CONSTRAINT "FK_099e7bbb1a294ec1dad49b42355"`);
        await queryRunner.query(`DROP INDEX "IDX_099e7bbb1a294ec1dad49b4235"`);
        await queryRunner.query(`ALTER TABLE "creances" DROP COLUMN "reference"`);
        await queryRunner.query(`ALTER TABLE "creances" DROP COLUMN "accountId"`);

        // --- 5. Drop the accounts table ---
        await queryRunner.query(`ALTER TABLE "accounts" DROP CONSTRAINT "FK_6a3c5c035edddf70c1f8bb75f97"`);
        await queryRunner.query(`DROP INDEX "IDX_6a3c5c035edddf70c1f8bb75f9"`);
        await queryRunner.query(`DROP TABLE "accounts"`);
    }

}
