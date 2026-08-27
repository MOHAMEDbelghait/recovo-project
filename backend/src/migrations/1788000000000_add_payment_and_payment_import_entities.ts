import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Creates the payment data model:
 *
 *   payment_imports — one row per imported payment file, with a UNIQUE
 *     constraint on filename for idempotency (rule 17).
 *
 *   payments — one row per confirmed payment transaction from the IT
 *     payment file, linked to an Account (not directly to a Creance,
 *     because the source identifies the account via grand_compte =
 *     Account.custcode and provides no confirmed créance identifier).
 *
 * Indexes:
 *   payments.accountId    — FK lookups and "all payments for this account" queries.
 *   payments.paymentDate  — date-range queries for reporting / reconciliation.
 *   payments.paymentImportId — find all payments from a specific import run.
 *   payment_imports.fileDate — query imports by business date without parsing filename.
 *   payment_imports.filename — implicitly indexed by the UNIQUE constraint.
 */
export class AddPaymentAndPaymentImportEntities1788000000000 implements MigrationInterface {
    name = "AddPaymentAndPaymentImportEntities1788000000000";

    public async up(queryRunner: QueryRunner): Promise<void> {
        // --- payment_imports table ---
        await queryRunner.query(`
            CREATE TABLE "payment_imports" (
                "id" varchar2(36) NOT NULL,
                "filename" varchar2(255) NOT NULL,
                "fileDate" date NOT NULL,
                "recordsProcessed" number DEFAULT 0 NOT NULL,
                "recordsImported" number DEFAULT 0 NOT NULL,
                "recordsUnmatched" number DEFAULT 0 NOT NULL,
                "recordsFailed" number DEFAULT 0 NOT NULL,
                "status" varchar2(16) NOT NULL,
                "errorMessage" varchar2(2000),
                "createdAt" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL,
                "updatedAt" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL,
                CONSTRAINT "CHK_PAYMENT_IMPORT_STATUS" CHECK ("status" IN ('SUCCESS', 'PARTIAL', 'FAILED')),
                CONSTRAINT "PK_payment_imports" PRIMARY KEY ("id"),
                CONSTRAINT "UQ_payment_imports_filename" UNIQUE ("filename")
            )
        `);

        await queryRunner.query(`CREATE INDEX "IDX_payment_imports_fileDate" ON "payment_imports" ("fileDate")`);

        // --- payments table ---
        await queryRunner.query(`
            CREATE TABLE "payments" (
                "id" varchar2(36) NOT NULL,
                "accountId" varchar2(36) NOT NULL,
                "amount" number(12,2) NOT NULL,
                "paymentDate" date NOT NULL,
                "numSerie" varchar2(64),
                "codCaisse" varchar2(64),
                "numDoc" varchar2(64),
                "paymentMethod" varchar2(64),
                "paymentImportId" varchar2(36),
                "importedAt" timestamp NOT NULL,
                "createdAt" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL,
                CONSTRAINT "PK_payments" PRIMARY KEY ("id")
            )
        `);

        await queryRunner.query(`CREATE INDEX "IDX_payments_accountId" ON "payments" ("accountId")`);
        await queryRunner.query(`CREATE INDEX "IDX_payments_paymentDate" ON "payments" ("paymentDate")`);
        await queryRunner.query(`CREATE INDEX "IDX_payments_paymentImportId" ON "payments" ("paymentImportId")`);

        await queryRunner.query(`
            ALTER TABLE "payments"
            ADD CONSTRAINT "FK_payments_accountId"
            FOREIGN KEY ("accountId") REFERENCES "accounts" ("id") ON DELETE CASCADE
        `);

        await queryRunner.query(`
            ALTER TABLE "payments"
            ADD CONSTRAINT "FK_payments_paymentImportId"
            FOREIGN KEY ("paymentImportId") REFERENCES "payment_imports" ("id") ON DELETE SET NULL
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "payments" DROP CONSTRAINT "FK_payments_paymentImportId"`);
        await queryRunner.query(`ALTER TABLE "payments" DROP CONSTRAINT "FK_payments_accountId"`);
        await queryRunner.query(`DROP INDEX "IDX_payments_paymentImportId"`);
        await queryRunner.query(`DROP INDEX "IDX_payments_paymentDate"`);
        await queryRunner.query(`DROP INDEX "IDX_payments_accountId"`);
        await queryRunner.query(`DROP TABLE "payments"`);

        await queryRunner.query(`DROP INDEX "IDX_payment_imports_fileDate"`);
        await queryRunner.query(`DROP TABLE "payment_imports"`);
    }
}
