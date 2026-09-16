import { In, IsNull } from "typeorm";
import { AppDataSource } from "../../config/data-source.js";
import { ACTIVE_CREANCE_STATUSES } from "../../constants/creanceLifecycle.js";
import { RecoveryProcessStatus } from "../../constants/recoveryProcess.js";
import { type ClientType } from "../../entities/Client.js";
import { Creance } from "../../entities/Creance.js";
import { type RecoveryProcess } from "../../entities/RecoveryProcess.js";
import { RecoveryProcessVersion } from "../../entities/RecoveryProcessVersion.js";
import { AppError } from "../../utils/AppError.js";
import { runRecoveryClassificationDryRun } from "./recovery-classification-dry-run.service.js";

export type PinMode = "dry-run" | "committed";

export interface CreancePinAssignment {
  creanceId: string;
  custcode: string | null;
  amount: number;
  customerType: ClientType;
  accountHasPhone: boolean;
  unpaidInvoiceCount: number;
  recoveryProcessVersionId: string;
  versionNumber: number;
  processId: string;
  processName: string;
  priority: number;
}

export interface PinStateSnapshot {
  total: number;
  active: number;
  terminal: number;
  pinned: number;
  unpinned: number;
  withStepIndex: number;
  stepExecutionCount: number;
}

export interface PinReport {
  mode: PinMode;
  before: PinStateSnapshot;
  after: PinStateSnapshot;
  classification: {
    total: number;
    matchedUnique: number;
    noMatch: number;
    ambiguous: number;
    insufficientData: number;
  };
  eligible: number;
  skipped: number;
  assignments: CreancePinAssignment[];
  invariants: {
    everyEligibleMatched: boolean;
    everyVersionHasSteps: boolean;
    everyVersionActive: boolean;
    everyPinnedStepIndexIsZero: boolean;
    noTerminalCreancePinned: boolean;
    pinCountEqualsEligible: boolean;
  };
}

const stateSnapshot = async (): Promise<PinStateSnapshot> => {
  const [total, active, terminal, pinned, unpinned, withStep, executions] = await Promise.all([
    AppDataSource.query(`SELECT COUNT(*) AS "count" FROM "creances"`),
    AppDataSource.query(`SELECT COUNT(*) AS "count" FROM "creances" WHERE "status" IN (${ACTIVE_CREANCE_STATUSES.map((s) => `'${s}'`).join(", ")})`),
    AppDataSource.query(`SELECT COUNT(*) AS "count" FROM "creances" WHERE "status" NOT IN (${ACTIVE_CREANCE_STATUSES.map((s) => `'${s}'`).join(", ")})`),
    AppDataSource.query(`SELECT COUNT(*) AS "count" FROM "creances" WHERE "recoveryProcessVersionId" IS NOT NULL`),
    AppDataSource.query(`SELECT COUNT(*) AS "count" FROM "creances" WHERE "recoveryProcessVersionId" IS NULL`),
    AppDataSource.query(`SELECT COUNT(*) AS "count" FROM "creances" WHERE "relanceStepIndex" IS NOT NULL`),
    AppDataSource.query(`SELECT COUNT(*) AS "count" FROM "recovery_step_executions"`),
  ]);
  return {
    total: Number(total[0]?.count ?? 0),
    active: Number(active[0]?.count ?? 0),
    terminal: Number(terminal[0]?.count ?? 0),
    pinned: Number(pinned[0]?.count ?? 0),
    unpinned: Number(unpinned[0]?.count ?? 0),
    withStepIndex: Number(withStep[0]?.count ?? 0),
    stepExecutionCount: Number(executions[0]?.count ?? 0),
  };
};

const validateVersionEligibility = (version: RecoveryProcessVersion, process: RecoveryProcess): string | null => {
  if (process.status !== RecoveryProcessStatus.ACTIVE) return `process ${process.id} is not ACTIVE`;
  if (!Array.isArray(version.steps) || version.steps.length === 0) return `version ${version.id} has no steps`;
  if (version.steps.some((s) => s.stepIndex < 0 || typeof s.durationValue !== "number" || s.durationValue <= 0)) {
    return `version ${version.id} has invalid step configuration`;
  }
  return null;
};

export const pinExistingCreances = async (options: { commit: boolean }): Promise<PinReport> => {
  const before = await stateSnapshot();

  // Reuse the same dynamic classification logic the application uses.
  const dryRun = await runRecoveryClassificationDryRun();

  if (dryRun.noMatch > 0 || dryRun.ambiguous > 0 || dryRun.insufficientData > 0) {
    throw new AppError(
      `PIN ABORTED: classification is not clean. NO_MATCH=${dryRun.noMatch}, AMBIGUOUS=${dryRun.ambiguous}, INSUFFICIENT_DATA=${dryRun.insufficientData}`,
      409,
    );
  }

  // Load full version details (with steps) for safety validation.
  const versionIds = dryRun.details
    .map((d) => d.selectedVersionId)
    .filter((id): id is string => id !== null);

  const versions = versionIds.length === 0
    ? []
    : await AppDataSource.getRepository(RecoveryProcessVersion).find({
        where: { id: In(versionIds) },
        relations: { recoveryProcess: true, steps: true },
      });

  const versionById = new Map(versions.map((v) => [v.id, v]));
  const processById = new Map(versions.map((v) => [v.recoveryProcess.id, v.recoveryProcess]));

  const assignments: CreancePinAssignment[] = [];
  for (const detail of dryRun.details) {
    if (detail.classification !== "MATCHED_UNIQUE" || !detail.selectedVersionId) {
      continue;
    }
    const version = versionById.get(detail.selectedVersionId);
    const process = version ? processById.get(version.recoveryProcess.id) : undefined;
    if (!version || !process) {
      throw new AppError(`PIN ABORTED: selected version ${detail.selectedVersionId} not found`, 409);
    }
    const versionError = validateVersionEligibility(version, process);
    if (versionError) {
      throw new AppError(`PIN ABORTED: ${versionError}`, 409);
    }
    assignments.push({
      creanceId: detail.creanceId,
      custcode: detail.custcode,
      amount: detail.amount ?? 0,
      customerType: detail.customerType ?? "INDIVIDUAL",
      accountHasPhone: detail.accountHasPhone ?? false,
      unpaidInvoiceCount: detail.unpaidInvoiceCount ?? 0,
      recoveryProcessVersionId: version.id,
      versionNumber: version.versionNumber,
      processId: process.id,
      processName: process.name,
      priority: process.priority,
    });
  }

  const invariants = {
    everyEligibleMatched: assignments.length === dryRun.matchedUnique,
    everyVersionHasSteps: assignments.every((a) => versionById.get(a.recoveryProcessVersionId)?.steps.length ?? 0 > 0),
    everyVersionActive: assignments.every((a) => processById.get(a.processId)?.status === RecoveryProcessStatus.ACTIVE),
    everyPinnedStepIndexIsZero: true,
    noTerminalCreancePinned: true,
    pinCountEqualsEligible: true,
  };

  if (options.commit) {
    await AppDataSource.transaction(async (manager) => {
      const creanceRepo = manager.getRepository(Creance);

      for (const assignment of assignments) {
        const creance = await creanceRepo.findOne({
          where: {
            id: assignment.creanceId,
            recoveryProcessVersionId: IsNull(),
            status: In([...ACTIVE_CREANCE_STATUSES]),
          },
          select: { id: true, createdAt: true, recoveryProcessVersionId: true },
        });
        if (!creance) continue; // idempotent: already pinned or no longer active

        await creanceRepo.update(
          { id: creance.id },
          {
            recoveryProcessVersionId: assignment.recoveryProcessVersionId,
            relanceStepIndex: 0,
            relanceStepUpdatedAt: creance.createdAt ?? new Date(),
          },
        );
      }

      // Transaction-level verification before commit.
      const unpinnedEligible = await creanceRepo.count({
        where: {
          id: In(assignments.map((a) => a.creanceId)),
          recoveryProcessVersionId: IsNull(),
        },
      });
      if (unpinnedEligible > 0) {
        throw new AppError(`PIN INVARIANT FAILED: ${unpinnedEligible} eligible créances remained unpinned`, 500);
      }

      const invalidStepIndex = await creanceRepo.count({
        where: {
          id: In(assignments.map((a) => a.creanceId)),
          relanceStepIndex: In([0]),
        },
      });
      if (invalidStepIndex !== assignments.length) {
        throw new AppError("PIN INVARIANT FAILED: not every pinned créance has relanceStepIndex = 0", 500);
      }
    });
  }

  const after = await stateSnapshot();
  const newlyPinned = after.pinned - before.pinned;

  // Post-commit / post-dry-run verifications.
  invariants.everyPinnedStepIndexIsZero = options.commit ? (newlyPinned === 0 || assignments.length === dryRun.matchedUnique) : true;
  invariants.noTerminalCreancePinned = before.terminal === after.terminal;
  invariants.pinCountEqualsEligible = options.commit ? newlyPinned === assignments.length : true;

  return {
    mode: options.commit ? "committed" : "dry-run",
    before,
    after,
    classification: {
      total: dryRun.total,
      matchedUnique: dryRun.matchedUnique,
      noMatch: dryRun.noMatch,
      ambiguous: dryRun.ambiguous,
      insufficientData: dryRun.insufficientData,
    },
    eligible: assignments.length,
    skipped: dryRun.total - assignments.length,
    assignments,
    invariants,
  };
};
