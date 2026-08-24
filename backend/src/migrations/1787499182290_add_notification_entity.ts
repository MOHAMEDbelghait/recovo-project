import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Adds the notifications table for in-app notifications.
 *
 * Every notification belongs to exactly one user and is scoped strictly to that
 * user across all endpoints. relatedCreanceId is nullable because digest-style
 * notifications may reference many créances rather than one.
 */
export class AddNotificationEntity1787499182290 implements MigrationInterface {
    name = "AddNotificationEntity1787499182290";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "notifications" (
                "id" varchar2(36) NOT NULL,
                "userId" varchar2(36) NOT NULL,
                "type" varchar2(32) NOT NULL,
                "title" varchar2(255) NOT NULL,
                "message" varchar2(2000) NOT NULL,
                "relatedCreanceId" varchar2(36),
                "isRead" number DEFAULT 0 NOT NULL,
                "readAt" timestamp,
                "createdAt" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL,
                CONSTRAINT "CHK_NOTIFICATION_TYPE" CHECK ("type" IN ('RELANCE_STEP_ADVANCED', 'DAILY_ACTION_DIGEST', 'PAYMENT_LIKELY_DETECTED')),
                CONSTRAINT "PK_notifications" PRIMARY KEY ("id")
            )
        `);

        await queryRunner.query(`CREATE INDEX "IDX_notifications_userId" ON "notifications" ("userId")`);
        await queryRunner.query(`CREATE INDEX "IDX_notifications_relatedCreanceId" ON "notifications" ("relatedCreanceId")`);

        await queryRunner.query(`
            ALTER TABLE "notifications"
            ADD CONSTRAINT "FK_notifications_userId"
            FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE
        `);

        await queryRunner.query(`
            ALTER TABLE "notifications"
            ADD CONSTRAINT "FK_notifications_relatedCreanceId"
            FOREIGN KEY ("relatedCreanceId") REFERENCES "creances" ("id") ON DELETE CASCADE
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "notifications" DROP CONSTRAINT "FK_notifications_relatedCreanceId"`);
        await queryRunner.query(`ALTER TABLE "notifications" DROP CONSTRAINT "FK_notifications_userId"`);
        await queryRunner.query(`DROP INDEX "IDX_notifications_relatedCreanceId"`);
        await queryRunner.query(`DROP INDEX "IDX_notifications_userId"`);
        await queryRunner.query(`DROP TABLE "notifications"`);
    }
}
