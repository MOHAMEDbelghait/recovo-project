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
  return { creance, lockedRepo, executions };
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
});
