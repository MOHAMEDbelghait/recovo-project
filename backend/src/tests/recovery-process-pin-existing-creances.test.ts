import { beforeEach, describe, expect, test, vi } from "vitest";
import { AppDataSource } from "../config/data-source.js";
import { pinExistingCreances } from "../modules/recovery-processes/recovery-process-pin-existing-creances.service.js";
import { runRecoveryClassificationDryRun } from "../modules/recovery-processes/recovery-classification-dry-run.service.js";
import { Creance } from "../entities/Creance.js";
import { RecoveryProcess } from "../entities/RecoveryProcess.js";
import { RecoveryProcessVersion } from "../entities/RecoveryProcessVersion.js";
import { RecoveryProcessStep } from "../entities/RecoveryProcessStep.js";

vi.mock("../config/data-source.js", () => ({
  AppDataSource: {
    query: vi.fn(),
    getRepository: vi.fn(),
    transaction: vi.fn(),
  },
}));

vi.mock("../modules/recovery-processes/recovery-classification-dry-run.service.js", () => ({
  runRecoveryClassificationDryRun: vi.fn(),
}));

describe("pinExistingCreances", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(AppDataSource.query).mockResolvedValue([{ count: 0 }]);
  });

  const makeVersion = (id: string, process: RecoveryProcess, steps: RecoveryProcessStep[]) => {
    const version = Object.assign(new RecoveryProcessVersion(), {
      id,
      versionNumber: 1,
      conditions: "{}",
      steps,
      recoveryProcess: process,
    });
    return version;
  };

  const makeProcess = (id: string, name: string, priority: number) =>
    Object.assign(new RecoveryProcess(), { id, name, priority, status: "ACTIVE" });

  test("aborts before writes if any active créance is NO_MATCH", async () => {
    vi.mocked(runRecoveryClassificationDryRun).mockResolvedValue({
      generatedAt: new Date().toISOString(),
      total: 2,
      matchedUnique: 1,
      noMatch: 1,
      ambiguous: 0,
      insufficientData: 0,
      details: [],
    } as Awaited<ReturnType<typeof runRecoveryClassificationDryRun>>);

    await expect(pinExistingCreances({ commit: false })).rejects.toThrow("NO_MATCH=1");
    expect(AppDataSource.transaction).not.toHaveBeenCalled();
  });

  test("aborts before writes if any active créance is AMBIGUOUS", async () => {
    vi.mocked(runRecoveryClassificationDryRun).mockResolvedValue({
      generatedAt: new Date().toISOString(),
      total: 2,
      matchedUnique: 0,
      noMatch: 0,
      ambiguous: 2,
      insufficientData: 0,
      details: [],
    } as Awaited<ReturnType<typeof runRecoveryClassificationDryRun>>);

    await expect(pinExistingCreances({ commit: false })).rejects.toThrow("AMBIGUOUS=2");
    expect(AppDataSource.transaction).not.toHaveBeenCalled();
  });

  test("aborts before writes if a selected version has no steps", async () => {
    const process = makeProcess("p-1", "Process One", 0);
    const version = makeVersion("v-1", process, []);

    vi.mocked(runRecoveryClassificationDryRun).mockResolvedValue({
      generatedAt: new Date().toISOString(),
      total: 1,
      matchedUnique: 1,
      noMatch: 0,
      ambiguous: 0,
      insufficientData: 0,
      details: [{
        creanceId: "c-1",
        custcode: "CUST1",
        status: "PENDING",
        amount: 100,
        customerType: "INDIVIDUAL",
        accountHasPhone: false,
        unpaidInvoiceCount: 1,
        classification: "MATCHED_UNIQUE",
        selectedProcessId: process.id,
        selectedProcessName: process.name,
        selectedPriority: process.priority,
        selectedVersionId: version.id,
        selectedVersionNumber: version.versionNumber,
        reason: null,
      }],
    } as Awaited<ReturnType<typeof runRecoveryClassificationDryRun>>);

    vi.mocked(AppDataSource.getRepository).mockImplementation((entity) => {
      if (entity === RecoveryProcessVersion) {
        return { find: vi.fn().mockResolvedValue([version]) } as never;
      }
      return {} as never;
    });

    await expect(pinExistingCreances({ commit: false })).rejects.toThrow("has no steps");
    expect(AppDataSource.transaction).not.toHaveBeenCalled();
  });

  test("returns dry-run report with eligible assignments when classification is clean", async () => {
    const process = makeProcess("p-1", "Process One", 0);
    const step = Object.assign(new RecoveryProcessStep(), {
      id: "s-1",
      stepIndex: 0,
      durationValue: 1,
      durationUnit: "DAY",
      actionType: "PLACEHOLDER",
      actionConfig: null,
    });
    const version = makeVersion("v-1", process, [step]);

    vi.mocked(runRecoveryClassificationDryRun).mockResolvedValue({
      generatedAt: new Date().toISOString(),
      total: 2,
      matchedUnique: 2,
      noMatch: 0,
      ambiguous: 0,
      insufficientData: 0,
      details: [
        {
          creanceId: "c-1",
          custcode: "CUST1",
          status: "PENDING",
          amount: 100,
          customerType: "INDIVIDUAL",
          accountHasPhone: false,
          unpaidInvoiceCount: 1,
          classification: "MATCHED_UNIQUE",
          selectedProcessId: process.id,
          selectedProcessName: process.name,
          selectedPriority: process.priority,
          selectedVersionId: version.id,
          selectedVersionNumber: version.versionNumber,
          reason: null,
        },
        {
          creanceId: "c-2",
          custcode: "CUST2",
          status: "PENDING",
          amount: 200,
          customerType: "ORGANIZATION",
          accountHasPhone: true,
          unpaidInvoiceCount: 2,
          classification: "MATCHED_UNIQUE",
          selectedProcessId: process.id,
          selectedProcessName: process.name,
          selectedPriority: process.priority,
          selectedVersionId: version.id,
          selectedVersionNumber: version.versionNumber,
          reason: null,
        },
      ],
    } as Awaited<ReturnType<typeof runRecoveryClassificationDryRun>>);

    vi.mocked(AppDataSource.getRepository).mockImplementation((entity) => {
      if (entity === RecoveryProcessVersion) {
        return { find: vi.fn().mockResolvedValue([version]) } as never;
      }
      return {} as never;
    });

    const report = await pinExistingCreances({ commit: false });
    expect(report.mode).toBe("dry-run");
    expect(report.eligible).toBe(2);
    expect(report.classification.matchedUnique).toBe(2);
    expect(report.invariants.everyVersionHasSteps).toBe(true);
    expect(report.invariants.everyVersionActive).toBe(true);
    expect(AppDataSource.transaction).not.toHaveBeenCalled();
  });

  test("commit mode updates eligible unpinned créances with relanceStepIndex=0", async () => {
    const process = makeProcess("p-1", "Process One", 0);
    const step = Object.assign(new RecoveryProcessStep(), {
      id: "s-1",
      stepIndex: 0,
      durationValue: 1,
      durationUnit: "DAY",
      actionType: "PLACEHOLDER",
      actionConfig: null,
    });
    const version = makeVersion("v-1", process, [step]);

    vi.mocked(runRecoveryClassificationDryRun).mockResolvedValue({
      generatedAt: new Date().toISOString(),
      total: 1,
      matchedUnique: 1,
      noMatch: 0,
      ambiguous: 0,
      insufficientData: 0,
      details: [{
        creanceId: "c-1",
        custcode: "CUST1",
        status: "PENDING",
        amount: 100,
        customerType: "INDIVIDUAL",
        accountHasPhone: false,
        unpaidInvoiceCount: 1,
        classification: "MATCHED_UNIQUE",
        selectedProcessId: process.id,
        selectedProcessName: process.name,
        selectedPriority: process.priority,
        selectedVersionId: version.id,
        selectedVersionNumber: version.versionNumber,
        reason: null,
      }],
    } as Awaited<ReturnType<typeof runRecoveryClassificationDryRun>>);

    vi.mocked(AppDataSource.getRepository).mockImplementation((entity) => {
      if (entity === RecoveryProcessVersion) {
        return { find: vi.fn().mockResolvedValue([version]) } as never;
      }
      return {} as never;
    });

    let queryCall = 0;
    vi.mocked(AppDataSource.query).mockImplementation(async (sql: string) => {
      queryCall += 1;
      const isAfter = queryCall > 7;
      if (sql.includes('"recoveryProcessVersionId" IS NOT NULL')) return [{ count: isAfter ? 1 : 0 }];
      if (sql.includes('"recoveryProcessVersionId" IS NULL')) return [{ count: isAfter ? 0 : 1 }];
      if (sql.includes('"relanceStepIndex" IS NOT NULL')) return [{ count: isAfter ? 1 : 0 }];
      return [{ count: 0 }];
    });

    const updates: Array<{ id: string; data: Partial<Creance> }> = [];
    const mockCreanceRepo = {
      findOne: vi.fn().mockResolvedValue(Object.assign(new Creance(), { id: "c-1", createdAt: new Date("2026-01-01"), recoveryProcessVersionId: null })),
      update: vi.fn(async (criteria: { id: string }, data: Partial<Creance>) => {
        updates.push({ id: criteria.id, data });
      }),
      count: vi.fn().mockResolvedValueOnce(0).mockResolvedValueOnce(1),
    };

    vi.mocked(AppDataSource.transaction).mockImplementation(async (cb) => {
      const manager = {
        getRepository: vi.fn().mockReturnValue(mockCreanceRepo),
      };
      return await (cb as (manager: unknown) => Promise<unknown>)(manager as never);
    });

    const report = await pinExistingCreances({ commit: true });
    expect(report.mode).toBe("committed");
    expect(updates).toHaveLength(1);
    expect(updates[0].data.recoveryProcessVersionId).toBe("v-1");
    expect(updates[0].data.relanceStepIndex).toBe(0);
    expect(updates[0].data.relanceStepUpdatedAt).toEqual(new Date("2026-01-01"));
    expect(report.invariants.pinCountEqualsEligible).toBe(true);
  });

  test("rerunning in commit mode is idempotent for already-pinned créances", async () => {
    // All eligible créances are already pinned; the dry-run returns zero candidates.
    vi.mocked(runRecoveryClassificationDryRun).mockResolvedValue({
      generatedAt: new Date().toISOString(),
      total: 0,
      matchedUnique: 0,
      noMatch: 0,
      ambiguous: 0,
      insufficientData: 0,
      details: [],
    } as Awaited<ReturnType<typeof runRecoveryClassificationDryRun>>);

    vi.mocked(AppDataSource.query).mockResolvedValue([{ count: 0 }]);

    const mockCreanceRepo = {
      findOne: vi.fn(),
      update: vi.fn(),
      count: vi.fn().mockResolvedValue(0),
    };

    vi.mocked(AppDataSource.transaction).mockImplementation(async (cb) => {
      const manager = {
        getRepository: vi.fn().mockReturnValue(mockCreanceRepo),
      };
      return await (cb as (manager: unknown) => Promise<unknown>)(manager as never);
    });

    const report = await pinExistingCreances({ commit: true });
    expect(mockCreanceRepo.findOne).not.toHaveBeenCalled();
    expect(mockCreanceRepo.update).not.toHaveBeenCalled();
    expect(report.eligible).toBe(0);
    expect(report.invariants.pinCountEqualsEligible).toBe(true);
  });
});
