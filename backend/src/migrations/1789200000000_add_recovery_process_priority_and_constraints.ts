import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Migration: add process priority and enforce uniqueness for version/step
 * ordering. Also strengthen step duration with a positive-value check.
 *
 * Do NOT run this migration automatically; apply it with
 * `npm run typeorm -- migration:run` when a real Oracle connection is
 * available and the recovery-process tables already exist.
 */
export class AddRecoveryProcessPriorityAndConstraints1789200000000 implements MigrationInterface {
  name = "AddRecoveryProcessPriorityAndConstraints1789200000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "recovery_processes"
      ADD "priority" int DEFAULT 0 NOT NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "recovery_processes"
      ADD CONSTRAINT "CHK_RECOVERY_PROCESS_PRIORITY" CHECK ("priority" >= 0)
    `);

    await queryRunner.query(`
      ALTER TABLE "recovery_process_versions"
      ADD CONSTRAINT "UQ_RECOVERY_PROCESS_VERSION_NUMBER"
        UNIQUE ("recoveryProcessId", "versionNumber")
    `);

    await queryRunner.query(`
      ALTER TABLE "recovery_process_steps"
      ADD CONSTRAINT "UQ_RECOVERY_PROCESS_STEP_INDEX"
        UNIQUE ("recoveryProcessVersionId", "stepIndex")
    `);
    await queryRunner.query(`
      ALTER TABLE "recovery_process_steps"
      ADD CONSTRAINT "CHK_RECOVERY_PROCESS_STEP_DURATION" CHECK ("durationValue" > 0)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "recovery_process_steps" DROP CONSTRAINT "CHK_RECOVERY_PROCESS_STEP_DURATION"
    `);
    await queryRunner.query(`
      ALTER TABLE "recovery_process_steps" DROP CONSTRAINT "UQ_RECOVERY_PROCESS_STEP_INDEX"
    `);
    await queryRunner.query(`
      ALTER TABLE "recovery_process_versions" DROP CONSTRAINT "UQ_RECOVERY_PROCESS_VERSION_NUMBER"
    `);
    await queryRunner.query(`
      ALTER TABLE "recovery_processes" DROP CONSTRAINT "CHK_RECOVERY_PROCESS_PRIORITY"
    `);
    await queryRunner.query(`
      ALTER TABLE "recovery_processes" DROP COLUMN "priority"
    `);
  }
}
