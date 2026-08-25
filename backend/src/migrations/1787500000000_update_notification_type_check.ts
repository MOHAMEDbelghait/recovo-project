import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Adds UNASSIGNED_CREANCE_ADVANCED to the notifications type CHECK constraint.
 */
export class UpdateNotificationTypeCheck1787500000000 implements MigrationInterface {
    name = "UpdateNotificationTypeCheck1787500000000";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "notifications" DROP CONSTRAINT "CHK_NOTIFICATION_TYPE"
        `);
        await queryRunner.query(`
            ALTER TABLE "notifications"
            ADD CONSTRAINT "CHK_NOTIFICATION_TYPE"
            CHECK ("type" IN ('RELANCE_STEP_ADVANCED', 'UNASSIGNED_CREANCE_ADVANCED', 'DAILY_ACTION_DIGEST', 'PAYMENT_LIKELY_DETECTED'))
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "notifications" DROP CONSTRAINT "CHK_NOTIFICATION_TYPE"
        `);
        await queryRunner.query(`
            ALTER TABLE "notifications"
            ADD CONSTRAINT "CHK_NOTIFICATION_TYPE"
            CHECK ("type" IN ('RELANCE_STEP_ADVANCED', 'DAILY_ACTION_DIGEST', 'PAYMENT_LIKELY_DETECTED'))
        `);
    }
}
