import type { MigrationInterface, QueryRunner } from "typeorm";

export class AddRecoveryStepExecutions1789400000000 implements MigrationInterface {
  name = "AddRecoveryStepExecutions1789400000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "recovery_step_executions" (
        "id" varchar2(36) NOT NULL,
        "creanceId" varchar2(36) NOT NULL,
        "recoveryProcessVersionId" varchar2(36) NOT NULL,
        "recoveryProcessStepId" varchar2(36) NOT NULL,
        "stepIndex" int NOT NULL,
        "actionType" varchar2(32) NOT NULL,
        "success" number(1) NOT NULL,
        "allowAdvance" number(1) NOT NULL,
        "message" varchar2(2000),
        "externalReference" varchar2(255),
        "idempotencyKey" varchar2(255) NOT NULL,
        "attemptedAt" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL,
        CONSTRAINT "PK_RECOVERY_STEP_EXECUTIONS" PRIMARY KEY ("id"),
        CONSTRAINT "FK_RECOVERY_EXEC_CREANCE" FOREIGN KEY ("creanceId") REFERENCES "creances"("id"),
        CONSTRAINT "FK_RECOVERY_EXEC_VERSION" FOREIGN KEY ("recoveryProcessVersionId") REFERENCES "recovery_process_versions"("id"),
        CONSTRAINT "FK_RECOVERY_EXEC_STEP" FOREIGN KEY ("recoveryProcessStepId") REFERENCES "recovery_process_steps"("id"),
        CONSTRAINT "CHK_RECOVERY_EXEC_SUCCESS" CHECK ("success" IN (0, 1)),
        CONSTRAINT "CHK_RECOVERY_EXEC_ADVANCE" CHECK ("allowAdvance" IN (0, 1))
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_RECOVERY_EXEC_CREANCE_ATTEMPT"
      ON "recovery_step_executions" ("creanceId", "attemptedAt")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_RECOVERY_EXEC_VERSION_STEP"
      ON "recovery_step_executions" ("recoveryProcessVersionId", "stepIndex")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "recovery_step_executions"`);
  }
}
