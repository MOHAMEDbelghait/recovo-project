import type { MigrationInterface, QueryRunner } from "typeorm";

export class MakePaymentImportIdRequired1788770904129 implements MigrationInterface {
  name = "MakePaymentImportIdRequired1788770904129";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DECLARE
        constraint_name USER_CONSTRAINTS.CONSTRAINT_NAME%TYPE;
      BEGIN
        SELECT uc.CONSTRAINT_NAME INTO constraint_name
        FROM USER_CONSTRAINTS uc
        JOIN USER_CONS_COLUMNS ucc ON ucc.CONSTRAINT_NAME = uc.CONSTRAINT_NAME
        WHERE uc.TABLE_NAME = 'payments'
          AND uc.CONSTRAINT_TYPE = 'R'
          AND ucc.COLUMN_NAME = 'paymentImportId';
        EXECUTE IMMEDIATE 'ALTER TABLE "payments" DROP CONSTRAINT "' || constraint_name || '"';
      EXCEPTION
        WHEN NO_DATA_FOUND THEN NULL;
      END;
    `);
    await queryRunner.query(`
      DECLARE
        nullable_value USER_TAB_COLUMNS.NULLABLE%TYPE;
      BEGIN
        SELECT NULLABLE INTO nullable_value
        FROM USER_TAB_COLUMNS
        WHERE TABLE_NAME = 'payments' AND COLUMN_NAME = 'paymentImportId';
        IF nullable_value = 'Y' THEN
          EXECUTE IMMEDIATE 'ALTER TABLE "payments" MODIFY "paymentImportId" varchar2(36) NOT NULL';
        END IF;
      END;
    `);
    await queryRunner.query(`
      ALTER TABLE "payments"
      ADD CONSTRAINT "FK_payments_paymentImportId"
      FOREIGN KEY ("paymentImportId") REFERENCES "payment_imports" ("id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "payments" DROP CONSTRAINT "FK_payments_paymentImportId"`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" MODIFY "paymentImportId" varchar2(36) NULL`,
    );
    await queryRunner.query(`
      ALTER TABLE "payments"
      ADD CONSTRAINT "FK_payments_paymentImportId"
      FOREIGN KEY ("paymentImportId") REFERENCES "payment_imports" ("id") ON DELETE SET NULL
    `);
  }
}
