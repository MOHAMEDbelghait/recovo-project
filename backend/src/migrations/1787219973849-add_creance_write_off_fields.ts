import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Adds the WRITTEN_OFF créance status and the fields needed to record a
 * human-made write-off decision: writeOffReason (enum) and writeOffAt
 * (timestamp). The status CHECK constraint is widened to include WRITTEN_OFF,
 * and a new CHECK constraint validates writeOffReason values.
 *
 * The up migration is guarded with existence checks so it is safe to run on a
 * local dev database where TypeORM synchronize may have already applied some
 * of these changes (e.g. the columns and write-off reason check) but left the
 * status check stale.
 */
export class AddCreanceWriteOffFields1787219973849 implements MigrationInterface {
    name = 'AddCreanceWriteOffFields1787219973849'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
      BEGIN
        EXECUTE IMMEDIATE 'ALTER TABLE "creances" ADD "writeOffReason" varchar2(32)';
      EXCEPTION
        WHEN OTHERS THEN IF SQLCODE != -1430 THEN RAISE; END IF;
      END;
    `);
        await queryRunner.query(`
      BEGIN
        EXECUTE IMMEDIATE 'ALTER TABLE "creances" ADD "writeOffAt" timestamp';
      EXCEPTION
        WHEN OTHERS THEN IF SQLCODE != -1430 THEN RAISE; END IF;
      END;
    `);

        await queryRunner.query(`
      BEGIN
        EXECUTE IMMEDIATE 'ALTER TABLE "creances" DROP CONSTRAINT "CHK_CREANCE_STATUS"';
      EXCEPTION
        WHEN OTHERS THEN IF SQLCODE != -2443 THEN RAISE; END IF;
      END;
    `);
        await queryRunner.query(`ALTER TABLE "creances" ADD CONSTRAINT "CHK_CREANCE_STATUS" CHECK ("status" IN ('PENDING', 'IN_PROGRESS', 'PROMISED', 'PAID', 'DISPUTED', 'LEGAL', 'UNRECOVERED', 'WRITTEN_OFF'))`);

        await queryRunner.query(`
      BEGIN
        EXECUTE IMMEDIATE 'ALTER TABLE "creances" DROP CONSTRAINT "CHK_CREANCE_WRITE_OFF_REASON"';
      EXCEPTION
        WHEN OTHERS THEN IF SQLCODE != -2443 THEN RAISE; END IF;
      END;
    `);
        await queryRunner.query(`ALTER TABLE "creances" ADD CONSTRAINT "CHK_CREANCE_WRITE_OFF_REASON" CHECK ("writeOffReason" IS NULL OR "writeOffReason" IN ('NO_CONTACT_OR_FILES', 'DECEASED', 'SIM_TEST', 'CONFIRMED_FRAUD', 'MISSING_DOCUMENTATION', 'FULLY_ESCALATED_NO_PAYMENT'))`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
      BEGIN
        EXECUTE IMMEDIATE 'ALTER TABLE "creances" DROP CONSTRAINT "CHK_CREANCE_WRITE_OFF_REASON"';
      EXCEPTION
        WHEN OTHERS THEN IF SQLCODE != -2443 THEN RAISE; END IF;
      END;
    `);

        await queryRunner.query(`
      BEGIN
        EXECUTE IMMEDIATE 'ALTER TABLE "creances" DROP CONSTRAINT "CHK_CREANCE_STATUS"';
      EXCEPTION
        WHEN OTHERS THEN IF SQLCODE != -2443 THEN RAISE; END IF;
      END;
    `);
        await queryRunner.query(`ALTER TABLE "creances" ADD CONSTRAINT "CHK_CREANCE_STATUS" CHECK ("status" IN ('PENDING', 'IN_PROGRESS', 'PROMISED', 'PAID', 'DISPUTED', 'LEGAL', 'UNRECOVERED'))`);

        await queryRunner.query(`ALTER TABLE "creances" DROP COLUMN "writeOffAt"`);
        await queryRunner.query(`ALTER TABLE "creances" DROP COLUMN "writeOffReason"`);
    }

}
