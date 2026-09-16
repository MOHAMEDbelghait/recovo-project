import { Decimal } from "decimal.js";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { AppDataSource } from "../config/data-source.js";
import { importRow } from "../modules/billing-import/billing-import.service.js";
import type { ParsedBillingRow } from "../modules/billing-import/billing-import.types.js";
import { RecoveryStepExecutor } from "../modules/recovery-processes/recovery-step-executor.js";
import { selectRecoveryProcessVersion } from "../modules/recovery-processes/recovery-processes.selector.js";
import { runRelanceCheck } from "../modules/relance-scheduler/relance-scheduler.service.js";

vi.mock("../config/data-source.js", () => ({
  AppDataSource: { getRepository: vi.fn(), transaction: vi.fn() },
}));
vi.mock("../modules/notifications/notifications.service.js", () => ({
  createNotification: vi.fn().mockResolvedValue(undefined),
  buildRelanceStepNotification: vi.fn().mockReturnValue({ type: "RELANCE_DUE", title: "Due", message: "Due" }),
  NotificationsService: {
    notifyPaymentLikely: vi.fn().mockResolvedValue(undefined),
    notifyAssignment: vi.fn().mockResolvedValue(undefined),
  },
}));
vi.mock("../modules/payments/payments.service.js", () => ({
  PaymentsService: { confirmedTotalsForCreanceIds: vi.fn().mockResolvedValue(new Map()) },
}));
vi.mock("../utils/auditLogger.js", () => ({ audit: vi.fn().mockResolvedValue(undefined) }));

const row = (amount: number): ParsedBillingRow => ({
  rowNumber: 1,
  custcode: "CUST-E2E",
  nomCompte: "Lifecycle",
  prenomCompte: "Test",
  wilaya: null,
  address: null,
  csType: "INDIVIDUAL",
  csGroup: null,
  cardNum: "CARD-E2E",
  numRegistre: null,
  totFactureIn: new Decimal(amount),
  nbreFactureImpayer: 6,
  montantEng: new Decimal(0),
  reasonBlacklist: null,
  commercialCode: null,
  accountActiveDate: null,
  accountSnapshotDeactDate: null,
  totalFactureRaw: null,
  totalFactureDp: null,
  totalFactureCo: null,
  paidInvoiceCount: null,
  totalGcRaw: null,
  referenceBL: "REF-E2E",
  birthdate: null,
});

const counters = () => ({
  clientsCreated: 0,
  accountsCreated: 0,
  accountsUpdated: 0,
  creancesCreated: 0,
  creancesUpdated: 0,
  multiCreanceAccountsFound: 0,
});

const condition = (value: number) => JSON.stringify({
  type: "group",
  operator: "AND",
  children: [{ type: "condition", field: "AMOUNT", operator: ">=", value }],
});

const step = (stepIndex: number, durationValue: number) => ({
  id: `step-${stepIndex}`,
  stepIndex,
  durationValue,
  durationUnit: "DAY",
  actionType: "PLACEHOLDER",
  actionConfig: null,
});

describe("Recovery Process billing-to-scheduler lifecycle", () => {
  beforeEach(() => vi.clearAllMocks());

  test("selects, pins, refreshes, and executes the persisted version to stable completion", async () => {
    const clients: Record<string, unknown>[] = [];
    const accounts: Record<string, unknown>[] = [];
    const creances: Record<string, any>[] = [];
    const interactions = [{ id: "interaction-1" }];
    const documents = [{ id: "document-1" }];
    const payments = [{ id: "payment-1" }];
    const processes = [
      { id: "process-a", name: "Process A", status: "ACTIVE", priority: 10, versions: [{ id: "version-a1", versionNumber: 1, recoveryProcess: { id: "process-a", name: "Process A" }, conditions: condition(10_000), steps: [step(0, 1)] }] },
      { id: "process-b", name: "Process B", status: "ACTIVE", priority: 0, versions: [{ id: "version-b1", versionNumber: 1, recoveryProcess: { id: "process-b", name: "Process B" }, conditions: condition(10_000), steps: [step(0, 1), step(1, 2)] }] },
      { id: "process-c", name: "Process C", status: "ACTIVE", priority: 5, versions: [{
        id: "version-c1",
        versionNumber: 1,
        recoveryProcess: { id: "process-c", name: "Process C" },
        conditions: JSON.stringify({
          type: "group",
          operator: "AND",
          children: [{ type: "condition", field: "CUSTOMER_TYPE", operator: "=", value: "INDIVIDUAL" }],
        }),
        steps: [step(0, 1)],
      }] },
    ];

    const clientRepo = {
      findOne: vi.fn().mockResolvedValue(null),
      create: vi.fn((value) => value),
      save: vi.fn(async (value) => {
        const saved = { id: `client-${clients.length + 1}`, ...value };
        clients.push(saved);
        return saved;
      }),
    };
    const accountRepo = {
      findOne: vi.fn(async () => accounts[0] ?? null),
      create: vi.fn((value) => value),
      save: vi.fn(async (value) => {
        const saved = { id: "account-1", ...value };
        accounts.push(saved);
        return saved;
      }),
      update: vi.fn(async (_where, patch) => Object.assign(accounts[0], patch)),
    };
    const creanceRepo = {
      find: vi.fn(async () => creances),
      findOne: vi.fn(async ({ where }: { where: { id: string } }) =>
        creances.find((item) => item.id === where.id) ?? null),
      create: vi.fn((value) => value),
      save: vi.fn(async (value) => {
        const client = clients.find((item) => item.id === accounts[0].clientId)!;
        const saved = {
          id: "creance-1",
          assignedUserId: null,
          createdAt: value.relanceStepUpdatedAt,
          account: { ...accounts[0], client },
          ...value,
        };
        creances.push(saved);
        return saved;
      }),
      update: vi.fn(async (where, patch) => {
        const found = creances.find((item) => item.id === where.id)!;
        Object.assign(found, patch);
        return { affected: 1 };
      }),
    };
    const executionRepo = {
      create: vi.fn((value) => value),
      save: vi.fn(async (value) => value),
    };
    const manager = {
      getRepository: (entity: { name: string }) => {
        if (entity.name === "Client") return clientRepo;
        if (entity.name === "Account") return accountRepo;
        if (entity.name === "RecoveryStepExecution") return executionRepo;
        return creanceRepo;
      },
    };
    const processRepo = { find: vi.fn(async () => processes) };
    const versionRepo = { find: vi.fn(async () => processes.flatMap((process) => process.versions)) };
    const userRepo = { find: vi.fn().mockResolvedValue([]) };
    vi.mocked(AppDataSource.getRepository).mockImplementation((entity: { name: string }) => {
      if (entity.name === "RecoveryProcess") return processRepo as never;
      if (entity.name === "RecoveryProcessVersion") return versionRepo as never;
      if (entity.name === "Creance") return creanceRepo as never;
      return userRepo as never;
    });
    vi.mocked(AppDataSource.transaction).mockImplementation(async (callback) => callback(manager as never));

    await importRow(manager as never, row(15_000), new Map(), new Map(), counters());
    const created = creances[0];
    const enteredAt = created.relanceStepUpdatedAt as Date;
    expect(created.recoveryProcessVersionId).toBe("version-b1");
    expect(created.relanceStepIndex).toBe(0);
    expect(enteredAt).toBeInstanceOf(Date);

    processes[1].versions.push({
      id: "version-b2",
      versionNumber: 2,
      conditions: condition(1),
      steps: [step(0, 10)],
    });
    const executeSpy = vi.spyOn(RecoveryStepExecutor, "execute");

    await runRelanceCheck(undefined, new Date(enteredAt.getTime() + 86_400_000 - 1));
    expect(executeSpy).not.toHaveBeenCalled();
    await runRelanceCheck(undefined, new Date(enteredAt.getTime() + 86_400_000));
    expect(created.relanceStepIndex).toBe(1);
    expect(created.recoveryProcessVersionId).toBe("version-b1");

    const secondEnteredAt = created.relanceStepUpdatedAt as Date;
    await runRelanceCheck(undefined, new Date(secondEnteredAt.getTime() + 2 * 86_400_000 - 1));
    expect(executeSpy).toHaveBeenCalledTimes(1);
    await runRelanceCheck(undefined, new Date(secondEnteredAt.getTime() + 2 * 86_400_000));
    expect(created.relanceStepIndex).toBe(2);
    expect(executeSpy).toHaveBeenCalledTimes(2);
    await runRelanceCheck(undefined, new Date(secondEnteredAt.getTime() + 10 * 86_400_000));
    expect(executeSpy).toHaveBeenCalledTimes(2);

    const completedIndex = created.relanceStepIndex;
    const completedAt = created.relanceStepUpdatedAt;
    await importRow(manager as never, row(12_000), new Map(), new Map(), counters());
    expect(created.amount.toNumber()).toBe(12_000);
    expect(created.recoveryProcessVersionId).toBe("version-b1");
    expect(created.relanceStepIndex).toBe(completedIndex);
    expect(created.relanceStepUpdatedAt).toBe(completedAt);
    expect(interactions).toEqual([{ id: "interaction-1" }]);
    expect(documents).toEqual([{ id: "document-1" }]);
    expect(payments).toEqual([{ id: "payment-1" }]);
  });

  test("isolates malformed and inactive processes while choosing the lowest matching version", async () => {
    const nested = JSON.stringify({
      type: "group",
      operator: "AND",
      children: [
        { type: "condition", field: "AMOUNT", operator: ">=", value: 100_000 },
        {
          type: "group",
          operator: "OR",
          children: [
            { type: "condition", field: "CUSTOMER_TYPE", operator: "=", value: "ORGANIZATION" },
            { type: "condition", field: "UNPAID_INVOICE_COUNT", operator: ">=", value: 5 },
          ],
        },
      ],
    });
    const processRepo = {
      find: vi.fn().mockResolvedValue([
        { id: "broken", status: "ACTIVE", priority: 100, versions: [{ id: "broken-v1", versionNumber: 1, conditions: "invalid-json" }] },
        { id: "inactive", status: "INACTIVE", priority: 50, versions: [{ id: "inactive-v1", versionNumber: 1, conditions: condition(1) }] },
        {
          id: "valid",
          status: "ACTIVE",
          priority: 20,
          versions: [
            { id: "valid-v2", versionNumber: 2, conditions: nested },
            { id: "valid-v1", versionNumber: 1, conditions: nested },
          ],
        },
      ]),
    };
    vi.mocked(AppDataSource.getRepository).mockReturnValue(processRepo as never);

    await expect(selectRecoveryProcessVersion({
      amount: 100_000,
      unpaidInvoiceCount: 0,
      customerType: "ORGANIZATION",
    })).resolves.toBe("valid-v1");
    await expect(selectRecoveryProcessVersion({
      amount: 99_999,
      unpaidInvoiceCount: 5,
      customerType: "ORGANIZATION",
    })).resolves.toBeNull();
    expect(processRepo.find).toHaveBeenCalledWith(expect.objectContaining({ where: { status: "ACTIVE" } }));
  });

  test("fails safely on equal highest priorities without selecting an arbitrary version", async () => {
    vi.mocked(AppDataSource.getRepository).mockReturnValue({
      find: vi.fn().mockResolvedValue([
        { id: "a", status: "ACTIVE", priority: 20, versions: [{ id: "a-v1", versionNumber: 1, conditions: condition(1) }] },
        { id: "b", status: "ACTIVE", priority: 20, versions: [{ id: "b-v1", versionNumber: 1, conditions: condition(1) }] },
      ]),
    } as never);

    await expect(selectRecoveryProcessVersion({
      amount: 10_000,
      unpaidInvoiceCount: 1,
      customerType: "INDIVIDUAL",
    })).rejects.toMatchObject({ statusCode: 409, message: expect.stringContaining("Ambiguous") });
  });
});
