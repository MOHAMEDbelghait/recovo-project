import { randomUUID } from "node:crypto";
import type { MigrationInterface, QueryRunner } from "typeorm";
import {
  DEFAULT_RECOVERY_PROCESS_ID,
  DEFAULT_RECOVERY_VERSION_ORDER,
  DEFAULT_RECOVERY_VERSION_STEPS,
  DEFAULT_RECOVERY_VERSION_CONDITIONS,
} from "../constants/defaultRecoveryProcess.js";

/**
 * Migration: introduce RecoveryProcess/Version/Step and migrate existing
 * Creance rows off the fixed A/B/C/D relanceTrackId onto the new
 * recoveryProcessVersionId.
 *
 * Strategy:
 *   1. Create recovery_processes, recovery_process_versions, recovery_process_steps.
 *   2. Insert one default RecoveryProcess (ACTIVE) with four versions that
 *      structurally mirror the legacy tracks A/B/C/D. Conditions are the
 *      closest representable form using the supported AMOUNT and
 *      UNPAID_INVOICE_COUNT fields. The old Track C vs Track D split depended
 *      on Account.phone, which is not yet a supported condition field; the
 *      limitation is logged explicitly and the versions are still created so
 *      existing Creances can be pinned to their original track/version.
 *   3. Add recoveryProcessVersionId to creances and backfill it from the
 *      legacy relanceTrackId.
 *   4. Drop relanceTrackId and its CHECK constraint.
 *   5. Verify the backfill: every Creance must have a non-null, valid
 *      recoveryProcessVersionId and counts must reconcile.
 */
export class AddRecoveryProcessesAndMigrateTracks1789113174785 implements MigrationInterface {
  name = "AddRecoveryProcessesAndMigrateTracks1789113174785";

  private countValue(rows: Array<{ count: number | string }>): number {
    return Number(rows[0]?.count ?? 0);
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    // -------------------------------------------------------------------
    // 1. Create tables
    // -------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE "recovery_processes" (
        "id" varchar2(36) NOT NULL,
        "name" varchar2(255) NOT NULL,
        "description" varchar2(2000) NULL,
        "status" varchar2(16) DEFAULT 'ACTIVE' NOT NULL,
        "createdByUserId" varchar2(36) NULL,
        "createdAt" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL,
        "updatedAt" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL,
        CONSTRAINT "CHK_RECOVERY_PROCESS_STATUS" CHECK ("status" IN ('ACTIVE', 'INACTIVE')),
        CONSTRAINT "PK_RECOVERY_PROCESSES" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "recovery_process_versions" (
        "id" varchar2(36) NOT NULL,
        "recoveryProcessId" varchar2(36) NOT NULL,
        "versionNumber" int NOT NULL,
        "conditions" clob NOT NULL,
        "isImmutable" number DEFAULT 0 NOT NULL,
        "createdByUserId" varchar2(36) NULL,
        "createdAt" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL,
        CONSTRAINT "CHK_RECOVERY_PROCESS_VERSION_NUMBER" CHECK ("versionNumber" > 0),
        CONSTRAINT "PK_RECOVERY_PROCESS_VERSIONS" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "recovery_process_steps" (
        "id" varchar2(36) NOT NULL,
        "recoveryProcessVersionId" varchar2(36) NOT NULL,
        "stepIndex" int NOT NULL,
        "durationValue" number NOT NULL,
        "durationUnit" varchar2(16) NOT NULL,
        "actionType" varchar2(32) DEFAULT 'PLACEHOLDER' NOT NULL,
        "actionConfig" clob NULL,
        "createdAt" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL,
        CONSTRAINT "PK_RECOVERY_PROCESS_STEPS" PRIMARY KEY ("id"),
        CONSTRAINT "FK_RECOVERY_PROCESS_STEPS_VERSION"
          FOREIGN KEY ("recoveryProcessVersionId")
          REFERENCES "recovery_process_versions"("id")
      )
    `);

    await queryRunner.query(`
      ALTER TABLE "recovery_process_versions"
      ADD CONSTRAINT "FK_RECOVERY_PROCESS_VERSIONS_PROCESS"
        FOREIGN KEY ("recoveryProcessId")
        REFERENCES "recovery_processes"("id")
    `);

    // -------------------------------------------------------------------
    // 2. Insert default process and versions
    // -------------------------------------------------------------------
    await queryRunner.query(
      `INSERT INTO "recovery_processes" ("id", "name", "description", "status")
       VALUES (:1, :2, :3, :4)`,
      [
        DEFAULT_RECOVERY_PROCESS_ID,
        "Default Recovery",
        "Migrated default recovery process mirroring the legacy A/B/C/D relance tracks.",
        "ACTIVE",
      ],
    );

    for (const [idx, versionId] of DEFAULT_RECOVERY_VERSION_ORDER.entries()) {
      const versionNumber = idx + 1;
      await queryRunner.query(
        `INSERT INTO "recovery_process_versions"
         ("id", "recoveryProcessId", "versionNumber", "conditions", "isImmutable", "createdByUserId")
         VALUES (:1, :2, :3, :4, :5, NULL)`,
        [versionId, DEFAULT_RECOVERY_PROCESS_ID, versionNumber, DEFAULT_RECOVERY_VERSION_CONDITIONS[versionId], 1],
      );

      for (const step of DEFAULT_RECOVERY_VERSION_STEPS[versionId] ?? []) {
        await queryRunner.query(
          `INSERT INTO "recovery_process_steps"
           ("id", "recoveryProcessVersionId", "stepIndex", "durationValue", "durationUnit", "actionType", "actionConfig")
           VALUES (:1, :2, :3, :4, :5, :6, :7)`,
          [
            randomUUID(),
            versionId,
            step.stepIndex,
            step.daysSinceCreation,
            "DAY",
            "PLACEHOLDER",
            JSON.stringify({ legacyActionLabel: step.actionLabel, legacyActor: step.actor }),
          ],
        );
      }
    }

    // -------------------------------------------------------------------
    // 3. Add new Creance column and backfill
    // -------------------------------------------------------------------
    await queryRunner.query(`ALTER TABLE "creances" ADD "recoveryProcessVersionId" varchar2(36)`);

    for (const [idx, versionId] of DEFAULT_RECOVERY_VERSION_ORDER.entries()) {
      const trackId = `TRACK_${String.fromCharCode(65 + idx)}`;
      await queryRunner.query(
        `UPDATE "creances"
         SET "recoveryProcessVersionId" = :1
         WHERE "relanceTrackId" = :2`,
        [versionId, trackId],
      );
    }

    // -------------------------------------------------------------------
    // 4. Verify backfill
    // -------------------------------------------------------------------
    const total = this.countValue(
      await queryRunner.query(`SELECT COUNT(*) AS "count" FROM "creances"`),
    );
    const nullCount = this.countValue(
      await queryRunner.query(`SELECT COUNT(*) AS "count" FROM "creances" WHERE "recoveryProcessVersionId" IS NULL`),
    );
    const versionCounts: Record<string, number> = {};
    for (const versionId of DEFAULT_RECOVERY_VERSION_ORDER) {
      versionCounts[versionId] = this.countValue(
        await queryRunner.query(
          `SELECT COUNT(*) AS "count" FROM "creances" WHERE "recoveryProcessVersionId" = :1`,
          [versionId],
        ),
      );
    }
    const reconciledTotal = Object.values(versionCounts).reduce((sum, count) => sum + count, 0);

    for (const [idx, versionId] of DEFAULT_RECOVERY_VERSION_ORDER.entries()) {
      const trackId = `TRACK_${String.fromCharCode(65 + idx)}`;
      queryRunner.connection.logger.log("info", `${trackId} -> ${versionId}: ${versionCounts[versionId]}`);
    }
    queryRunner.connection.logger.log("info", `Total existing Creance rows: ${total}`);
    queryRunner.connection.logger.log("info", `Total migrated rows: ${reconciledTotal}`);
    queryRunner.connection.logger.log("info", `Unmigrated (null) rows: ${nullCount}`);

    if (nullCount > 0 || reconciledTotal !== total) {
      throw new Error(
        `recoveryProcessVersionId migration verification failed: total=${total}, migrated=${reconciledTotal}, null=${nullCount}`,
      );
    }

    // -------------------------------------------------------------------
    // 5. Clean up legacy track column
    // -------------------------------------------------------------------
    await queryRunner.query(`ALTER TABLE "creances" DROP CONSTRAINT "CHK_CREANCE_RELANCE_TRACK"`);
    await queryRunner.query(`ALTER TABLE "creances" DROP COLUMN "relanceTrackId"`);
    await queryRunner.query(`ALTER TABLE "creances" MODIFY "recoveryProcessVersionId" NOT NULL`);
    await queryRunner.query(`
      ALTER TABLE "creances"
      ADD CONSTRAINT "FK_CREANCES_RECOVERY_PROCESS_VERSION"
        FOREIGN KEY ("recoveryProcessVersionId")
        REFERENCES "recovery_process_versions"("id")
    `);

    queryRunner.connection.logger.log(
      "info",
      "MIGRATION NOTE: legacy Track C vs Track D distinction depended on Account.phone, which is not yet a supported RecoveryConditionField. Both tracks were migrated as separate versions with best-effort AMOUNT/UNPAID_INVOICE_COUNT conditions.",
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "creances" DROP CONSTRAINT "FK_CREANCES_RECOVERY_PROCESS_VERSION"`);
    await queryRunner.query(`ALTER TABLE "creances" DROP COLUMN "recoveryProcessVersionId"`);
    await queryRunner.query(`ALTER TABLE "creances" ADD "relanceTrackId" varchar2(16)`);
    await queryRunner.query(`
      ALTER TABLE "creances"
      ADD CONSTRAINT "CHK_CREANCE_RELANCE_TRACK"
      CHECK ("relanceTrackId" IN ('TRACK_A', 'TRACK_B', 'TRACK_C', 'TRACK_D'))
    `);

    await queryRunner.query(`DROP TABLE "recovery_process_steps"`);
    await queryRunner.query(`DROP TABLE "recovery_process_versions"`);
    await queryRunner.query(`DROP TABLE "recovery_processes"`);
  }
}
