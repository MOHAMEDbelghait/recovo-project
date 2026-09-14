import { AppDataSource } from "../config/data-source.js";
import { env } from "../config/env.js";
import { runRecoveryClassificationDryRun } from "../modules/recovery-processes/recovery-classification-dry-run.service.js";

interface SafetySnapshot {
  creances: Array<{
    id: string;
    recoveryProcessVersionId: string | null;
    relanceStepIndex: number;
    relanceStepUpdatedAt: Date | null;
  }>;
  executionCount: number;
}

const snapshot = async (): Promise<SafetySnapshot> => {
  const [creances, executions] = await Promise.all([
    AppDataSource.query(`SELECT "id", "recoveryProcessVersionId", "relanceStepIndex", "relanceStepUpdatedAt" FROM "creances" ORDER BY "id"`),
    AppDataSource.query(`SELECT COUNT(*) AS "count" FROM "recovery_step_executions"`),
  ]);
  return { creances, executionCount: Number(executions[0]?.count ?? 0) };
};

const main = async () => {
  if (env.NODE_ENV !== "development") {
    throw new Error("RECOVERY CLASSIFICATION DRY RUN is restricted to NODE_ENV=development");
  }

  await AppDataSource.initialize();
  try {
    const before = await snapshot();
    const report = await runRecoveryClassificationDryRun();
    const after = await snapshot();
    if (JSON.stringify(before) !== JSON.stringify(after)) {
      throw new Error("DRY RUN SAFETY CHECK FAILED: database state changed");
    }
    const reconciled = report.matchedUnique + report.noMatch + report.ambiguous + report.insufficientData;
    if (reconciled !== report.total) {
      throw new Error(`DRY RUN COUNT CHECK FAILED: ${reconciled} classifications for ${report.total} créances`);
    }
    console.log(JSON.stringify({
      mode: "READ_ONLY_DRY_RUN",
      safety: {
        creanceCountUnchanged: before.creances.length === after.creances.length,
        creanceRecoveryStateUnchanged: true,
        recoveryStepExecutionCountUnchanged: before.executionCount === after.executionCount,
      },
      report,
    }, null, 2));
  } finally {
    await AppDataSource.destroy();
  }
};

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
