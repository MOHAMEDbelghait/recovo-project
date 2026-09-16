import { Decimal } from "decimal.js";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { AppDataSource } from "../config/data-source.js";
import { RecoveryStepExecutor } from "../modules/recovery-processes/recovery-step-executor.js";
import { runRelanceCheck } from "../modules/relance-scheduler/relance-scheduler.service.js";

vi.mock("../config/data-source.js", () => ({
  AppDataSource: { getRepository: vi.fn(), transaction: vi.fn() },
}));
vi.mock("../modules/recovery-processes/recovery-step-executor.js", () => ({
  RecoveryStepExecutor: { execute: vi.fn() },
}));
vi.mock("../modules/notifications/notifications.service.js", () => ({
  createNotification: vi.fn().mockResolvedValue(undefined),
  buildRelanceStepNotification: vi.fn().mockReturnValue({ type: "RELANCE_DUE", title: "Due", message: "Due" }),
  NotificationsService: { notifyPaymentLikely: vi.fn().mockResolvedValue(undefined) },
}));
vi.mock("../modules/payments/payments.service.js", () => ({
  PaymentsService: { confirmedTotalsForCreanceIds: vi.fn().mockResolvedValue(new Map()) },
}));
vi.mock("../utils/auditLogger.js", () => ({ audit: vi.fn().mockResolvedValue(undefined) }));

const now = new Date("2026-01-10T00:00:00Z");

const setup = (stepIndex: number, stepCount: number) => {
  const version = {
    id: "version-1",
    versionNumber: 1,
    recoveryProcess: { id: "process-1", name: "Track A" },
    steps: Array.from({ length: stepCount }, (_, index) => ({
      id: `step-${index}`,
      stepIndex: index,
      durationValue: 1,
      durationUnit: "DAY",
      actionType: "PLACEHOLDER",
      actionConfig: null,
    })),
  };
  const creance = {
    id: "creance-1",
    status: "IN_PROGRESS",
    assignedUserId: null,
    originalAmount: new Decimal(100),
    recoveryProcessVersionId: "version-1",
    relanceStepIndex: stepIndex,
    relanceStepUpdatedAt: new Date("2026-01-01T00:00:00Z"),
    createdAt: new Date("2026-01-01T00:00:00Z"),
    account: {
      custcode: "CUST-1",
      client: { id: "client-1", type: "INDIVIDUAL", lastName: "Test", firstName: null },
    },
  };
  const versionRepo = { find: vi.fn().mockResolvedValue([version]) };
  const creanceRepo = { find: vi.fn().mockImplementation(async () => [creance]) };
  const userRepo = { find: vi.fn().mockResolvedValue([]) };
  const executions: Record<string, unknown>[] = [];
  const executionRepo = {
    create: vi.fn((value) => value),
    save: vi.fn(async (value) => {
      executions.push(value);
      return value;
    }),
  };
  const lockedRepo = {
    findOne: vi.fn().mockImplementation(async () => ({
      id: creance.id,
      status: creance.status,
      relanceStepIndex: creance.relanceStepIndex,
      relanceStepUpdatedAt: creance.relanceStepUpdatedAt,
      createdAt: creance.createdAt,
    })),
    update: vi.fn().mockImplementation(async (_where, update) => {
      if (update.relanceStepIndex !== undefined) creance.relanceStepIndex = update.relanceStepIndex;
      if (update.relanceStepUpdatedAt !== undefined) creance.relanceStepUpdatedAt = update.relanceStepUpdatedAt;
      return { affected: 1 };
    }),
  };
  vi.mocked(AppDataSource.getRepository).mockImplementation((entity: { name: string }) => {
    if (entity.name === "RecoveryProcessVersion") return versionRepo as never;
    if (entity.name === "Creance") return creanceRepo as never;
    return userRepo as never;
  });
  vi.mocked(AppDataSource.transaction).mockImplementation(async (callback) =>
    callback({
      getRepository: (entity: { name: string }) =>
        entity.name === "RecoveryStepExecution" ? executionRepo : lockedRepo,
    } as never));
  return { version, creance, lockedRepo, executions };
};

describe("process-driven relance scheduler execution", () => {
  beforeEach(() => vi.clearAllMocks());

  test("allowAdvance=false keeps the current step and prevents an immediate duplicate execution", async () => {
    const { creance, executions } = setup(0, 2);
    vi.mocked(RecoveryStepExecutor.execute).mockResolvedValue({
      success: false,
      allowAdvance: false,
      actionLabel: null,
      actor: null,
      message: "retry later",
    });

    await runRelanceCheck(undefined, now);
    await runRelanceCheck(undefined, now);

    expect(creance.relanceStepIndex).toBe(0);
    expect(RecoveryStepExecutor.execute).toHaveBeenCalledTimes(1);
    expect(executions).toHaveLength(1);
    expect(executions[0]).toMatchObject({
      creanceId: "creance-1",
      recoveryProcessVersionId: "version-1",
      recoveryProcessStepId: "step-0",
      success: false,
      allowAdvance: false,
    });
  });

  test("allowAdvance=true advances exactly once and the next step waits from entry time", async () => {
    const { creance, executions } = setup(0, 2);
    vi.mocked(RecoveryStepExecutor.execute).mockResolvedValue({
      success: true,
      allowAdvance: true,
      actionLabel: "PLACEHOLDER",
      actor: "BDC",
      message: "executed",
      externalReference: "provider-123",
    });

    await runRelanceCheck(undefined, now);
    await runRelanceCheck(undefined, now);

    expect(creance.relanceStepIndex).toBe(1);
    expect(RecoveryStepExecutor.execute).toHaveBeenCalledTimes(1);
    expect(executions[0]).toMatchObject({
      success: true,
      allowAdvance: true,
      externalReference: "provider-123",
    });
  });

  test("success=true still does not advance when allowAdvance=false", async () => {
    const { creance, executions } = setup(0, 2);
    vi.mocked(RecoveryStepExecutor.execute).mockResolvedValue({
      success: true,
      allowAdvance: false,
      actionLabel: "SMS",
      actor: "SYSTEM",
      message: "accepted but held",
    });

    await runRelanceCheck(undefined, now);

    expect(creance.relanceStepIndex).toBe(0);
    expect(executions[0]).toMatchObject({ success: true, allowAdvance: false });
  });

  test("the final step executes once, preserves status, and remains completed on later runs", async () => {
    const { creance } = setup(1, 2);
    vi.mocked(RecoveryStepExecutor.execute).mockResolvedValue({
      success: true,
      allowAdvance: true,
      actionLabel: "PLACEHOLDER",
      actor: "BDC",
      message: "executed",
    });

    await runRelanceCheck(undefined, now);
    await runRelanceCheck(undefined, new Date("2026-02-10T00:00:00Z"));

    expect(creance.relanceStepIndex).toBe(2);
    expect(creance.status).toBe("IN_PROGRESS");
    expect(RecoveryStepExecutor.execute).toHaveBeenCalledTimes(1);
  });

  test.each([1, 4, 8])("a %s-step synthetic process completes at stepCount and stays stable", async (stepCount) => {
    const { creance } = setup(stepCount - 1, stepCount);
    vi.mocked(RecoveryStepExecutor.execute).mockResolvedValue({
      success: true,
      allowAdvance: true,
      actionLabel: "PLACEHOLDER",
      actor: "BDC",
      message: "executed",
    });

    await runRelanceCheck(undefined, now);
    expect(creance.relanceStepIndex).toBe(stepCount);
    expect(RecoveryStepExecutor.execute).toHaveBeenCalledTimes(1);

    await runRelanceCheck(undefined, new Date("2026-02-10T00:00:00Z"));
    expect(creance.relanceStepIndex).toBe(stepCount);
    expect(RecoveryStepExecutor.execute).toHaveBeenCalledTimes(1);
  });

  test("a step that is not yet due is not executed", async () => {
    const { creance } = setup(0, 2);
    const tooEarly = new Date("2026-01-01T12:00:00Z");
    await runRelanceCheck(undefined, tooEarly);
    expect(RecoveryStepExecutor.execute).not.toHaveBeenCalled();
    expect(creance.relanceStepIndex).toBe(0);
  });

  test("a step becomes due exactly at the duration boundary", async () => {
    const { creance } = setup(0, 2);
    const exactlyDue = new Date("2026-01-02T00:00:00Z");
    vi.mocked(RecoveryStepExecutor.execute).mockResolvedValue({
      success: true,
      allowAdvance: true,
      actionLabel: "PLACEHOLDER",
      actor: "BDC",
      message: "executed",
    });

    await runRelanceCheck(undefined, exactlyDue);
    expect(RecoveryStepExecutor.execute).toHaveBeenCalledOnce();
    expect(creance.relanceStepIndex).toBe(1);
  });

  test("different durations per step are respected independently", async () => {
    const { version, creance, executions } = setup(1, 3);
    version.steps[0].durationValue = 1;
    version.steps[1].durationValue = 5;
    version.steps[2].durationValue = 10;
    creance.relanceStepIndex = 1;
    creance.relanceStepUpdatedAt = new Date("2026-01-01T00:00:00Z");
    const checkAt = new Date("2026-01-06T00:00:00Z");

    vi.mocked(RecoveryStepExecutor.execute).mockResolvedValue({
      success: true,
      allowAdvance: true,
      actionLabel: "PLACEHOLDER",
      actor: "BDC",
      message: "executed",
    });

    await runRelanceCheck(undefined, checkAt);
    expect(RecoveryStepExecutor.execute).toHaveBeenCalledOnce();
    expect(executions[0]).toMatchObject({ stepIndex: 1 });
    expect(creance.relanceStepIndex).toBe(2);
  });

  test("a missing/inaccessible recovery process version is logged and skipped safely", async () => {
    const { creance } = setup(0, 2);
    creance.recoveryProcessVersionId = "unknown-version";
    await runRelanceCheck(undefined, now);
    expect(RecoveryStepExecutor.execute).not.toHaveBeenCalled();
  });

  test("checked, advanced, and failed are reported consistently", async () => {
    const { version } = setup(0, 2);
    vi.mocked(RecoveryStepExecutor.execute).mockResolvedValue({
      success: true,
      allowAdvance: true,
      actionLabel: "PLACEHOLDER",
      actor: "BDC",
      message: "executed",
    });

    const summary = await runRelanceCheck(undefined, now);
    expect(summary.checked).toBe(1);
    expect(summary.advanced).toBe(1);
    expect(summary.failed).toBe(0);
    expect(summary.byVersion[version.id]).toMatchObject({
      checked: 1,
      advanced: 1,
      processName: "Track A",
      versionNumber: 1,
    });
  });

  test("an executor exception increments failed and does not advance the creance", async () => {
    const { creance, version, executions } = setup(0, 2);
    vi.mocked(RecoveryStepExecutor.execute).mockRejectedValue(new Error("executor boom"));

    const summary = await runRelanceCheck(undefined, now);
    expect(summary.checked).toBe(1);
    expect(summary.advanced).toBe(0);
    expect(summary.failed).toBe(1);
    expect(summary.byVersion[version.id]).toMatchObject({
      checked: 1,
      advanced: 0,
      processName: "Track A",
      versionNumber: 1,
    });
    expect(creance.relanceStepIndex).toBe(0);
    expect(executions).toHaveLength(0);
  });
});
