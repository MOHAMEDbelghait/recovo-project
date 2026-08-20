import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Removes the SUPER_USER role from the system. Existing SUPER_USER accounts
 * are converted to ADMIN so they are not orphaned. The users table CHECK
 * constraint is narrowed to allow only ADMIN and USER.
 *
 * Down reverses the schema change (restoring the three-value CHECK
 * constraint) but does not attempt to restore original role values, because
 * the up migration is intentionally data-destructive at the role level.
 */
export class RemoveSuperUserRole1787230690843 implements MigrationInterface {
    name = "RemoveSuperUserRole1787230690843";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`UPDATE "users" SET "role" = 'ADMIN' WHERE "role" = 'SUPER_USER'`);

        await queryRunner.query(`
      BEGIN
        EXECUTE IMMEDIATE 'ALTER TABLE "users" DROP CONSTRAINT "CHK_USER_ROLE"';
      EXCEPTION
        WHEN OTHERS THEN IF SQLCODE != -2443 THEN RAISE; END IF;
      END;
    `);

        await queryRunner.query(`ALTER TABLE "users" ADD CONSTRAINT "CHK_USER_ROLE" CHECK ("role" IN ('ADMIN', 'USER'))`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
      BEGIN
        EXECUTE IMMEDIATE 'ALTER TABLE "users" DROP CONSTRAINT "CHK_USER_ROLE"';
      EXCEPTION
        WHEN OTHERS THEN IF SQLCODE != -2443 THEN RAISE; END IF;
      END;
    `);

        await queryRunner.query(`ALTER TABLE "users" ADD CONSTRAINT "CHK_USER_ROLE" CHECK ("role" IN ('ADMIN', 'SUPER_USER', 'USER'))`);
    }
}
