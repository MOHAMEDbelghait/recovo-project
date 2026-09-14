import { AppDataSource } from "../config/data-source.js";
import { LEGACY_RECOVERY_PROCESS_DEFINITIONS } from "../constants/legacyRecoveryProcesses.js";
import { RecoveryProcessStatus } from "../constants/recoveryProcess.js";
import { Creance } from "../entities/Creance.js";
import { RecoveryProcess } from "../entities/RecoveryProcess.js";
import { RecoveryStepExecution } from "../entities/RecoveryStepExecution.js";
import { env } from "../config/env.js";
import { RecoveryProcessesService } from "../modules/recovery-processes/recovery-processes.service.js";

const snapshotProtectedData = async () => {
  const [creances, executionCount] = await Promise.all([
    AppDataSource.getRepository(Creance).find({
      select: {
        id: true,
        recoveryProcessVersionId: true,
        relanceStepIndex: true,
        relanceStepUpdatedAt: true,
      },
      order: { id: "ASC" },
    }),
    AppDataSource.getRepository(RecoveryStepExecution).count(),
  ]);
  return { creances, executionCount };
};

const main = async () => {
  if (env.NODE_ENV !== "development") {
    throw new Error("Legacy Recovery Process configuration is restricted to NODE_ENV=development");
  }

  await AppDataSource.initialize();
  try {
    const before = await snapshotProtectedData();
    const processRepo = AppDataSource.getRepository(RecoveryProcess);

    for (const definition of LEGACY_RECOVERY_PROCESS_DEFINITIONS) {
      const matches = await processRepo.find({
        where: { name: definition.name },
        relations: { versions: { steps: true } },
      });
      if (matches.length > 1) throw new Error(`Duplicate Recovery Processes named ${definition.name}`);

      if (matches.length === 0) {
        await RecoveryProcessesService.create(definition, null);
        continue;
      }

      const process = matches[0];
      const versionOne = process.versions.find((version) => version.versionNumber === 1);
      if (!versionOne) throw new Error(`${definition.name} exists without Version 1; refusing to guess repair behavior`);
      if (process.versions.length !== 1) {
        throw new Error(`${definition.name} has additional versions; refusing to remove or rewrite version history`);
      }

      await RecoveryProcessesService.update(process.id, {
        name: definition.name,
        description: definition.description ?? null,
        priority: definition.priority,
        status: RecoveryProcessStatus.ACTIVE,
      });
      await RecoveryProcessesService.updateVersionConditions(versionOne.id, {
        conditions: definition.conditions,
      });
      await RecoveryProcessesService.updateVersionSteps(versionOne.id, {
        steps: definition.steps,
      });
    }

    const intendedNames = new Set(LEGACY_RECOVERY_PROCESS_DEFINITIONS.map(({ name }) => name));
    const allProcesses = await processRepo.find({ relations: { versions: true } });
    for (const process of allProcesses) {
      if (intendedNames.has(process.name) || process.status === RecoveryProcessStatus.INACTIVE) continue;
      await RecoveryProcessesService.update(process.id, { status: RecoveryProcessStatus.INACTIVE });
    }

    const after = await snapshotProtectedData();
    if (JSON.stringify(before) !== JSON.stringify(after)) {
      throw new Error("SAFETY CHECK FAILED: protected créance or execution data changed");
    }

    const finalProcesses = await processRepo.find({
      where: { status: RecoveryProcessStatus.ACTIVE },
      relations: { versions: { steps: true } },
      order: { priority: "ASC", versions: { versionNumber: "ASC", steps: { stepIndex: "ASC" } } },
    });
    console.log(JSON.stringify({
      mode: "DEVELOPMENT_LEGACY_RECOVERY_CONFIGURATION",
      protectedDataUnchanged: true,
      activeProcesses: finalProcesses.map((process) => ({
        id: process.id,
        name: process.name,
        priority: process.priority,
        versions: process.versions.map((version) => ({
          id: version.id,
          versionNumber: version.versionNumber,
          isImmutable: Boolean(version.isImmutable),
          conditions: JSON.parse(version.conditions),
          steps: version.steps.map((step) => ({
            stepIndex: step.stepIndex,
            durationValue: step.durationValue,
            durationUnit: step.durationUnit,
            actionType: step.actionType,
            actionConfig: step.actionConfig ? JSON.parse(step.actionConfig) : null,
          })),
        })),
      })),
    }, null, 2));
  } finally {
    await AppDataSource.destroy();
  }
};

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
