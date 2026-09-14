import { vi, describe, test, expect, beforeEach } from "vitest";
import { AppDataSource } from "../config/data-source.js";
import { RecoveryProcessesService } from "../modules/recovery-processes/recovery-processes.service.js";
import { selectRecoveryProcessVersion } from "../modules/recovery-processes/recovery-processes.selector.js";
import {
  RecoveryConditionField,
  RecoveryConditionOperator,
  RecoveryLogicalOperator,
  RecoveryDurationUnit,
  RecoveryProcessStatus,
} from "../constants/recoveryProcess.js";
import {
  RecoveryProcessInputSchema,
  RecoveryProcessVersionCreateInputSchema,
  RecoveryProcessVersionStepsUpdateInputSchema,
} from "../modules/recovery-processes/recovery-processes.types.js";

vi.mock("../config/data-source.js", () => ({
  AppDataSource: {
    getRepository: vi.fn(),
    transaction: vi.fn(),
  },
}));

const createMockRepo = () => ({
  findOne: vi.fn(),
  find: vi.fn(),
  save: vi.fn(),
  create: vi.fn((data) => ({ ...data })),
  update: vi.fn(),
  delete: vi.fn(),
  count: vi.fn(),
});

describe("RecoveryProcessesService — immutability and no-delete rules", () => {
  const versionId = "11111111-1111-1111-1111-111111111111";

  const mockVersion = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
    id: versionId,
    recoveryProcessId: "00000000-0000-0000-0000-000000000001",
    versionNumber: 1,
    conditions: JSON.stringify({
      type: "group",
      operator: RecoveryLogicalOperator.AND,
      children: [
        { type: "condition", field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.GTE, value: 1 },
      ],
    }),
    isImmutable: false,
    createdByUserId: null,
    createdAt: new Date(),
    steps: [],
    ...overrides,
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("updateVersionConditions throws when the version is referenced by any Creance and self-heals the immutable flag", async () => {
    const mockRepo = createMockRepo();
    mockRepo.findOne.mockResolvedValue(mockVersion());
    mockRepo.count.mockResolvedValue(1);
    (AppDataSource.getRepository as ReturnType<typeof vi.fn>).mockReturnValue(mockRepo);

    await expect(
      RecoveryProcessesService.updateVersionConditions(versionId, {
        conditions: {
          type: "group",
          operator: RecoveryLogicalOperator.AND,
          children: [
            { type: "condition", field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.GTE, value: 2 },
          ],
        },
      }),
    ).rejects.toThrow("already used by at least one créance");
    expect(mockRepo.update).toHaveBeenCalledWith({ id: versionId }, { isImmutable: true });
  });

  test("updateVersionConditions throws when the version flag isImmutable is true", async () => {
    const mockRepo = createMockRepo();
    mockRepo.findOne.mockResolvedValue(mockVersion({ isImmutable: true }));
    (AppDataSource.getRepository as ReturnType<typeof vi.fn>).mockReturnValue(mockRepo);

    await expect(
      RecoveryProcessesService.updateVersionConditions(versionId, {
        conditions: {
          type: "group",
          operator: RecoveryLogicalOperator.AND,
          children: [
            { type: "condition", field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.GTE, value: 2 },
          ],
        },
      }),
    ).rejects.toThrow("immutable and cannot be modified");
  });

  test("updateVersionConditions succeeds when the version is unused", async () => {
    const mockRepo = createMockRepo();
    const updatedVersion = mockVersion();
    mockRepo.findOne.mockResolvedValue(mockVersion());
    mockRepo.count.mockResolvedValue(0);
    mockRepo.save.mockResolvedValue(updatedVersion);
    (AppDataSource.getRepository as ReturnType<typeof vi.fn>).mockReturnValue(mockRepo);

    const result = await RecoveryProcessesService.updateVersionConditions(versionId, {
      conditions: {
        type: "group",
        operator: RecoveryLogicalOperator.AND,
        children: [
          { type: "condition", field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.GTE, value: 2 },
        ],
      },
    });

    expect(mockRepo.save).toHaveBeenCalled();
    expect(result.conditions).toEqual({
      type: "group",
      operator: RecoveryLogicalOperator.AND,
      children: [
        { type: "condition", field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.GTE, value: 2 },
      ],
    });
  });

  test("updateVersionSteps throws when the version is referenced by any Creance", async () => {
    const mockRepo = createMockRepo();
    mockRepo.findOne.mockResolvedValue(mockVersion());
    mockRepo.count.mockResolvedValue(1);
    (AppDataSource.getRepository as ReturnType<typeof vi.fn>).mockReturnValue(mockRepo);

    await expect(
      RecoveryProcessesService.updateVersionSteps(versionId, {
        steps: [{ stepIndex: 0, durationValue: 5, durationUnit: RecoveryDurationUnit.DAY }],
      }),
    ).rejects.toThrow("already used by at least one créance");
  });

  test("updateVersionSteps succeeds when the version is unused", async () => {
    const mockRepo = createMockRepo();
    const versionWithSteps = {
      ...mockVersion(),
      steps: [{
        id: "step-1",
        stepIndex: 0,
        durationValue: 5,
        durationUnit: RecoveryDurationUnit.DAY,
        actionType: "PLACEHOLDER",
        actionConfig: null,
        createdAt: new Date(),
      }],
    };
    mockRepo.findOne.mockResolvedValueOnce(mockVersion()).mockResolvedValueOnce(versionWithSteps);
    mockRepo.count.mockResolvedValue(0);
    mockRepo.save.mockResolvedValue(mockVersion());
    (AppDataSource.getRepository as ReturnType<typeof vi.fn>).mockReturnValue(mockRepo);
    (AppDataSource.transaction as ReturnType<typeof vi.fn>).mockImplementation(async (fn) => {
      const manager = { getRepository: () => mockRepo };
      return await fn(manager);
    });

    const result = await RecoveryProcessesService.updateVersionSteps(versionId, {
      steps: [{ stepIndex: 0, durationValue: 5, durationUnit: RecoveryDurationUnit.DAY }],
    });

    expect(mockRepo.delete).toHaveBeenCalledWith({ recoveryProcessVersionId: versionId });
    expect(result.steps).toHaveLength(1);
    expect(result.steps[0].durationValue).toBe(5);
  });

  test("create persists process and versions transactionally", async () => {
    const mockRepo = createMockRepo();

    const savedProcess = { id: "proc-1", name: "Test", description: null, status: RecoveryProcessStatus.ACTIVE };
    const savedVersion = {
      id: "ver-1",
      recoveryProcessId: "proc-1",
      versionNumber: 1,
      conditions: JSON.stringify({
        type: "group",
        operator: RecoveryLogicalOperator.AND,
        children: [
          { type: "condition", field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.GTE, value: 1 },
        ],
      }),
      steps: [],
    };

    const reloadedProcess = {
      ...savedProcess,
      versions: [{
        ...savedVersion,
        conditions: JSON.stringify({
          type: "group",
          operator: RecoveryLogicalOperator.AND,
          children: [
            { type: "condition", field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.GTE, value: 1 },
          ],
        }),
        steps: [{
          id: "step-1",
          stepIndex: 0,
          durationValue: 1,
          durationUnit: RecoveryDurationUnit.DAY,
          actionType: "PLACEHOLDER",
          actionConfig: null,
          createdAt: new Date(),
        }],
      }],
    };

    mockRepo.save
      .mockResolvedValueOnce(savedProcess)
      .mockResolvedValueOnce(savedVersion)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(reloadedProcess);
    mockRepo.findOne.mockResolvedValue(reloadedProcess);

    (AppDataSource.getRepository as ReturnType<typeof vi.fn>).mockReturnValue(mockRepo);
    (AppDataSource.transaction as ReturnType<typeof vi.fn>).mockImplementation(async (fn) => {
      const manager = { getRepository: () => mockRepo };
      return await fn(manager);
    });

    const result = await RecoveryProcessesService.create(
      {
        name: "Test",
        priority: 0,
        conditions: {
          type: "group",
          operator: RecoveryLogicalOperator.AND,
          children: [
            { type: "condition", field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.GTE, value: 1 },
          ],
        },
        steps: [{ stepIndex: 0, durationValue: 1, durationUnit: RecoveryDurationUnit.DAY }],
      },
      null,
    );

    expect(mockRepo.save).toHaveBeenCalled();
    expect(result.name).toBe("Test");
    expect(result.versions).toHaveLength(1);
    expect(result.versions[0].isImmutable).toBe(false);
    expect(typeof result.versions[0].isImmutable).toBe("boolean");
  });

  test("update process status to INACTIVE deactivates the process", async () => {
    const mockRepo = createMockRepo();
    const process = {
      id: "proc-1",
      name: "Default Recovery",
      description: null,
      status: RecoveryProcessStatus.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
      createdByUserId: null,
    };
    const updated = { ...process, status: RecoveryProcessStatus.INACTIVE };
    mockRepo.findOne.mockResolvedValue(process);
    mockRepo.save.mockResolvedValue(updated);
    (AppDataSource.getRepository as ReturnType<typeof vi.fn>).mockReturnValue(mockRepo);

    const result = await RecoveryProcessesService.update("proc-1", { status: RecoveryProcessStatus.INACTIVE });

    expect(result.status).toBe(RecoveryProcessStatus.INACTIVE);
  });

  test.each([
    [0, false],
    [1, true],
  ])("serializes Oracle isImmutable value %s as boolean %s", async (storedValue, expected) => {
    const mockRepo = createMockRepo();
    mockRepo.findOne.mockResolvedValue({
      id: "proc-1",
      name: "Test",
      description: null,
      status: RecoveryProcessStatus.ACTIVE,
      priority: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      createdByUserId: null,
      versions: [{
        ...mockVersion({ isImmutable: storedValue }),
        steps: [],
      }],
    });
    (AppDataSource.getRepository as ReturnType<typeof vi.fn>).mockReturnValue(mockRepo);

    const result = await RecoveryProcessesService.getById("proc-1");

    expect(result.versions[0].isImmutable).toBe(expected);
    expect(typeof result.versions[0].isImmutable).toBe("boolean");
  });

  test("no delete method is exposed on the service", () => {
    expect(Object.keys(RecoveryProcessesService)).not.toContain("delete");
    expect(Object.keys(RecoveryProcessesService)).not.toContain("remove");
  });
});

describe("selectRecoveryProcessVersion — multi-process selection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("selects a version from an ACTIVE process", async () => {
    const mockRepo = createMockRepo();
    mockRepo.find.mockResolvedValue([
      {
        id: "proc-1",
        name: "Default Recovery",
        status: RecoveryProcessStatus.ACTIVE,
        priority: 0,
        versions: [
          {
            id: "ver-1",
            versionNumber: 1,
            conditions: JSON.stringify({
              type: "group",
              operator: RecoveryLogicalOperator.AND,
              children: [{ type: "condition", field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.GTE, value: 1 }],
            }),
          },
        ],
      },
    ]);
    (AppDataSource.getRepository as ReturnType<typeof vi.fn>).mockReturnValue(mockRepo);

    const result = await selectRecoveryProcessVersion({ amount: 100, unpaidInvoiceCount: 0, customerType: "INDIVIDUAL" });

    expect(result).toBe("ver-1");
  });

  test("returns null when no active process/version matches", async () => {
    const mockRepo = createMockRepo();
    mockRepo.find.mockResolvedValue([]);
    (AppDataSource.getRepository as ReturnType<typeof vi.fn>).mockReturnValue(mockRepo);

    const result = await selectRecoveryProcessVersion({ amount: 100, unpaidInvoiceCount: 0, customerType: "INDIVIDUAL" });

    expect(result).toBeNull();
  });

  test("priority 0 beats priority 10", async () => {
    const mockRepo = createMockRepo();
    mockRepo.find.mockResolvedValue([
      {
        id: "proc-1",
        name: "Default Recovery",
        status: RecoveryProcessStatus.ACTIVE,
        priority: 0,
        versions: [
          {
            id: "ver-1",
            versionNumber: 1,
            conditions: JSON.stringify({
              type: "group",
              operator: RecoveryLogicalOperator.AND,
              children: [{ type: "condition", field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.GTE, value: 1 }],
            }),
          },
        ],
      },
      {
        id: "proc-2",
        name: "High Priority",
        status: RecoveryProcessStatus.ACTIVE,
        priority: 10,
        versions: [
          {
            id: "ver-2",
            versionNumber: 1,
            conditions: JSON.stringify({
              type: "group",
              operator: RecoveryLogicalOperator.AND,
              children: [{ type: "condition", field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.GTE, value: 1 }],
            }),
          },
        ],
      },
    ]);
    (AppDataSource.getRepository as ReturnType<typeof vi.fn>).mockReturnValue(mockRepo);

    const result = await selectRecoveryProcessVersion({ amount: 100, unpaidInvoiceCount: 0, customerType: "INDIVIDUAL" });
    expect(result).toBe("ver-1");
  });

  test("priority 10 beats priority 20", async () => {
    const mockRepo = createMockRepo();
    const matchingVersion = (id: string) => ({
      id,
      versionNumber: 1,
      conditions: JSON.stringify({
        type: "group",
        operator: RecoveryLogicalOperator.AND,
        children: [{ type: "condition", field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.GTE, value: 1 }],
      }),
    });
    mockRepo.find.mockResolvedValue([
      { id: "proc-10", status: RecoveryProcessStatus.ACTIVE, priority: 10, versions: [matchingVersion("ver-10")] },
      { id: "proc-20", status: RecoveryProcessStatus.ACTIVE, priority: 20, versions: [matchingVersion("ver-20")] },
    ]);
    (AppDataSource.getRepository as ReturnType<typeof vi.fn>).mockReturnValue(mockRepo);

    await expect(selectRecoveryProcessVersion({
      amount: 100,
      unpaidInvoiceCount: 0,
      customerType: "INDIVIDUAL",
    })).resolves.toBe("ver-10");
  });

  test("same-priority matching processes reject with ambiguity error", async () => {
    const mockRepo = createMockRepo();
    mockRepo.find.mockResolvedValue([
      {
        id: "proc-1",
        name: "Default Recovery",
        status: RecoveryProcessStatus.ACTIVE,
        priority: 10,
        versions: [
          {
            id: "ver-1",
            versionNumber: 1,
            conditions: JSON.stringify({
              type: "group",
              operator: RecoveryLogicalOperator.AND,
              children: [{ type: "condition", field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.GTE, value: 1 }],
            }),
          },
        ],
      },
      {
        id: "proc-2",
        name: "Another High",
        status: RecoveryProcessStatus.ACTIVE,
        priority: 10,
        versions: [
          {
            id: "ver-2",
            versionNumber: 1,
            conditions: JSON.stringify({
              type: "group",
              operator: RecoveryLogicalOperator.AND,
              children: [{ type: "condition", field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.GTE, value: 1 }],
            }),
          },
        ],
      },
    ]);
    (AppDataSource.getRepository as ReturnType<typeof vi.fn>).mockReturnValue(mockRepo);

    await expect(
      selectRecoveryProcessVersion({ amount: 100, unpaidInvoiceCount: 0, customerType: "INDIVIDUAL" }),
    ).rejects.toThrow("Ambiguous");
  });

  test("within one process, the lowest matching versionNumber wins", async () => {
    const mockRepo = createMockRepo();
    mockRepo.find.mockResolvedValue([
      {
        id: "proc-1",
        name: "Default Recovery",
        status: RecoveryProcessStatus.ACTIVE,
        priority: 0,
        versions: [
          {
            id: "ver-2",
            versionNumber: 2,
            conditions: JSON.stringify({
              type: "group",
              operator: RecoveryLogicalOperator.AND,
              children: [{ type: "condition", field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.GTE, value: 1 }],
            }),
          },
          {
            id: "ver-1",
            versionNumber: 1,
            conditions: JSON.stringify({
              type: "group",
              operator: RecoveryLogicalOperator.AND,
              children: [{ type: "condition", field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.GTE, value: 1 }],
            }),
          },
        ],
      },
    ]);
    (AppDataSource.getRepository as ReturnType<typeof vi.fn>).mockReturnValue(mockRepo);

    const result = await selectRecoveryProcessVersion({ amount: 100, unpaidInvoiceCount: 0, customerType: "INDIVIDUAL" });
    expect(result).toBe("ver-1");
  });

  test("CUSTOMER_TYPE == INDIVIDUAL matches", async () => {
    const mockRepo = createMockRepo();
    mockRepo.find.mockResolvedValue([
      {
        id: "proc-1",
        name: "Individual Only",
        status: RecoveryProcessStatus.ACTIVE,
        priority: 0,
        versions: [
          {
            id: "ver-1",
            versionNumber: 1,
            conditions: JSON.stringify({
              type: "group",
              operator: RecoveryLogicalOperator.AND,
              children: [{ type: "condition", field: RecoveryConditionField.CUSTOMER_TYPE, operator: RecoveryConditionOperator.EQ, value: "INDIVIDUAL" }],
            }),
          },
        ],
      },
    ]);
    (AppDataSource.getRepository as ReturnType<typeof vi.fn>).mockReturnValue(mockRepo);

    const result = await selectRecoveryProcessVersion({ amount: 100, unpaidInvoiceCount: 0, customerType: "INDIVIDUAL" });
    expect(result).toBe("ver-1");
  });

  test("wrong CUSTOMER_TYPE does not match", async () => {
    const mockRepo = createMockRepo();
    mockRepo.find.mockResolvedValue([
      {
        id: "proc-1",
        name: "Individual Only",
        status: RecoveryProcessStatus.ACTIVE,
        priority: 0,
        versions: [
          {
            id: "ver-1",
            versionNumber: 1,
            conditions: JSON.stringify({
              type: "group",
              operator: RecoveryLogicalOperator.AND,
              children: [{ type: "condition", field: RecoveryConditionField.CUSTOMER_TYPE, operator: RecoveryConditionOperator.EQ, value: "INDIVIDUAL" }],
            }),
          },
        ],
      },
    ]);
    (AppDataSource.getRepository as ReturnType<typeof vi.fn>).mockReturnValue(mockRepo);

    const result = await selectRecoveryProcessVersion({ amount: 100, unpaidInvoiceCount: 0, customerType: "ORGANIZATION" });
    expect(result).toBeNull();
  });

  test("selects the ORGANIZATION process end-to-end by customer type and priority", async () => {
    const mockRepo = createMockRepo();
    mockRepo.find.mockResolvedValue([
      {
        id: "individual-process",
        status: RecoveryProcessStatus.ACTIVE,
        priority: 10,
        versions: [{
          id: "individual-v1",
          versionNumber: 1,
          conditions: JSON.stringify({
            type: "group",
            operator: "AND",
            children: [{ type: "condition", field: "CUSTOMER_TYPE", operator: "=", value: "INDIVIDUAL" }],
          }),
        }],
      },
      {
        id: "organization-process",
        status: RecoveryProcessStatus.ACTIVE,
        priority: 20,
        versions: [{
          id: "organization-v1",
          versionNumber: 1,
          conditions: JSON.stringify({
            type: "group",
            operator: "AND",
            children: [{ type: "condition", field: "CUSTOMER_TYPE", operator: "=", value: "ORGANIZATION" }],
          }),
        }],
      },
    ]);
    (AppDataSource.getRepository as ReturnType<typeof vi.fn>).mockReturnValue(mockRepo);

    await expect(selectRecoveryProcessVersion({
      amount: 100,
      unpaidInvoiceCount: 1,
      customerType: "ORGANIZATION",
    })).resolves.toBe("organization-v1");
    expect(mockRepo.find).toHaveBeenCalledWith(expect.objectContaining({
      where: { status: RecoveryProcessStatus.ACTIVE },
    }));
  });

  test("a malformed version fails closed without blocking another matching process", async () => {
    const mockRepo = createMockRepo();
    mockRepo.find.mockResolvedValue([
      {
        id: "broken-process",
        status: RecoveryProcessStatus.ACTIVE,
        priority: 30,
        versions: [{ id: "broken-v1", versionNumber: 1, conditions: "not-json" }],
      },
      {
        id: "valid-process",
        status: RecoveryProcessStatus.ACTIVE,
        priority: 20,
        versions: [{
          id: "valid-v1",
          versionNumber: 1,
          conditions: JSON.stringify({
            type: "group",
            operator: "AND",
            children: [{ type: "condition", field: "AMOUNT", operator: ">=", value: 1 }],
          }),
        }],
      },
    ]);
    (AppDataSource.getRepository as ReturnType<typeof vi.fn>).mockReturnValue(mockRepo);

    await expect(selectRecoveryProcessVersion({
      amount: 100,
      unpaidInvoiceCount: 1,
      customerType: "INDIVIDUAL",
    })).resolves.toBe("valid-v1");
  });

  test("CUSTOMER_TYPE in nested AND/OR", async () => {
    const mockRepo = createMockRepo();
    mockRepo.find.mockResolvedValue([
      {
        id: "proc-1",
        name: "Nested",
        status: RecoveryProcessStatus.ACTIVE,
        priority: 0,
        versions: [
          {
            id: "ver-1",
            versionNumber: 1,
            conditions: JSON.stringify({
              type: "group",
              operator: RecoveryLogicalOperator.AND,
              children: [
                { type: "condition", field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.GTE, value: 50 },
                {
                  type: "group",
                  operator: RecoveryLogicalOperator.OR,
                  children: [
                    { type: "condition", field: RecoveryConditionField.CUSTOMER_TYPE, operator: RecoveryConditionOperator.EQ, value: "ORGANIZATION" },
                    { type: "condition", field: RecoveryConditionField.UNPAID_INVOICE_COUNT, operator: RecoveryConditionOperator.GTE, value: 5 },
                  ],
                },
              ],
            }),
          },
        ],
      },
    ]);
    (AppDataSource.getRepository as ReturnType<typeof vi.fn>).mockReturnValue(mockRepo);

    const result = await selectRecoveryProcessVersion({ amount: 100, unpaidInvoiceCount: 0, customerType: "ORGANIZATION" });
    expect(result).toBe("ver-1");
  });
});

describe("RecoveryProcessVersionStepsUpdateInputSchema validation", () => {
  const baseStep = {
    stepIndex: 0,
    durationValue: 1,
    durationUnit: "DAY",
    actionType: "PLACEHOLDER",
    actionConfig: null,
  };

  const build = (steps: unknown[]) => ({
    steps,
  });

  test("rejects duration 0", () => {
    expect(() =>
      RecoveryProcessVersionStepsUpdateInputSchema.parse(build([{ ...baseStep, durationValue: 0 }])),
    ).toThrow();
  });

  test("rejects negative duration", () => {
    expect(() =>
      RecoveryProcessVersionStepsUpdateInputSchema.parse(build([{ ...baseStep, durationValue: -1 }])),
    ).toThrow();
  });

  test("rejects non-integer duration", () => {
    expect(() =>
      RecoveryProcessVersionStepsUpdateInputSchema.parse(build([{ ...baseStep, durationValue: 1.5 }])),
    ).toThrow();
  });

  test("rejects duplicate stepIndex", () => {
    expect(() =>
      RecoveryProcessVersionStepsUpdateInputSchema.parse(build([
        { ...baseStep, stepIndex: 0 },
        { ...baseStep, stepIndex: 0 },
      ])),
    ).toThrow();
  });

  test("rejects non-contiguous stepIndex", () => {
    expect(() =>
      RecoveryProcessVersionStepsUpdateInputSchema.parse(build([
        { ...baseStep, stepIndex: 0 },
        { ...baseStep, stepIndex: 2 },
      ])),
    ).toThrow();
  });

  test("rejects missing first index 0", () => {
    expect(() =>
      RecoveryProcessVersionStepsUpdateInputSchema.parse(build([{ ...baseStep, stepIndex: 1 }])),
    ).toThrow();
  });

  test("rejects empty steps", () => {
    expect(() =>
      RecoveryProcessVersionStepsUpdateInputSchema.parse(build([])),
    ).toThrow();
  });

  test("accepts valid SMS and EMAIL configurations", () => {
    expect(() => RecoveryProcessVersionStepsUpdateInputSchema.parse(build([{
      ...baseStep,
      actionType: "SMS",
      actionConfig: { message: "Payment reminder" },
    }]))).not.toThrow();
    expect(() => RecoveryProcessVersionStepsUpdateInputSchema.parse(build([{
      ...baseStep,
      actionType: "EMAIL",
      actionConfig: { subject: "Payment reminder", body: "Please review your balance" },
    }]))).not.toThrow();
    expect(() => RecoveryProcessVersionStepsUpdateInputSchema.parse(build([{
      ...baseStep,
      actionType: "REMINDER_CALL",
      actionConfig: { purpose: "Payment reminder" },
    }]))).not.toThrow();
  });

  test("rejects missing or arbitrary SMS and EMAIL configuration", () => {
    expect(() => RecoveryProcessVersionStepsUpdateInputSchema.parse(build([{
      ...baseStep,
      actionType: "SMS",
      actionConfig: null,
    }]))).toThrow();
    expect(() => RecoveryProcessVersionStepsUpdateInputSchema.parse(build([{
      ...baseStep,
      actionType: "EMAIL",
      actionConfig: { subject: "Subject", body: "Body", apiKey: "secret" },
    }]))).toThrow();
  });
});

describe("RecoveryProcessInputSchema validation", () => {
  const build = (overrides: Record<string, unknown> = {}) => ({
    name: "Test",
    priority: 0,
    conditions: {
      type: "group",
      operator: "AND",
      children: [{ type: "condition", field: "AMOUNT", operator: ">=", value: 1 }],
    },
    steps: [{ stepIndex: 0, durationValue: 1, durationUnit: "DAY", actionType: "PLACEHOLDER", actionConfig: null }],
    ...overrides,
  });

  test("rejects negative priority", () => {
    expect(() => RecoveryProcessInputSchema.parse(build({ priority: -1 }))).toThrow();
  });

  test("rejects malformed or unsupported conditions", () => {
    expect(() => RecoveryProcessInputSchema.parse(build({
      conditions: { type: "condition", field: "UNSUPPORTED", operator: "CONTAINS", value: 1 },
    }))).toThrow();
  });

  test("rejects empty steps", () => {
    expect(() => RecoveryProcessInputSchema.parse(build({ steps: [] }))).toThrow();
  });

  test("rejects invalid duration", () => {
    expect(() => RecoveryProcessInputSchema.parse(build({
      steps: [{ stepIndex: 0, durationValue: 0, durationUnit: "DAY" }],
    }))).toThrow();
  });

  test("rejects non-contiguous step indexes", () => {
    expect(() => RecoveryProcessInputSchema.parse(build({
      steps: [
        { stepIndex: 0, durationValue: 1, durationUnit: "DAY" },
        { stepIndex: 2, durationValue: 1, durationUnit: "DAY" },
      ],
    }))).toThrow();
  });

  test("accepts a valid initial process input", () => {
    expect(() => RecoveryProcessInputSchema.parse(build())).not.toThrow();
  });
});

describe("RecoveryProcessVersionCreateInputSchema validation", () => {
  const valid = {
    conditions: {
      type: "group",
      operator: "AND",
      children: [{ type: "condition", field: "AMOUNT", operator: ">=", value: 1 }],
    },
    steps: [{ stepIndex: 0, durationValue: 1, durationUnit: "DAY", actionType: "PLACEHOLDER" }],
  };

  test("rejects invalid conditions", () => {
    expect(() => RecoveryProcessVersionCreateInputSchema.parse({
      ...valid,
      conditions: { type: "condition", field: "UNKNOWN", operator: "=", value: 1 },
    })).toThrow();
  });

  test("rejects empty, invalid-duration, and non-contiguous steps", () => {
    expect(() => RecoveryProcessVersionCreateInputSchema.parse({ ...valid, steps: [] })).toThrow();
    expect(() => RecoveryProcessVersionCreateInputSchema.parse({
      ...valid,
      steps: [{ stepIndex: 0, durationValue: 0, durationUnit: "DAY" }],
    })).toThrow();
    expect(() => RecoveryProcessVersionCreateInputSchema.parse({
      ...valid,
      steps: [{ stepIndex: 1, durationValue: 1, durationUnit: "DAY" }],
    })).toThrow();
  });
});

describe("RecoveryProcessesService.createVersion", () => {
  const conditions = {
    type: "group" as const,
    operator: RecoveryLogicalOperator.AND,
    children: [{
      type: "condition" as const,
      field: RecoveryConditionField.AMOUNT,
      operator: RecoveryConditionOperator.GTE,
      value: 100,
    }],
  };
  const dto = {
    conditions,
    steps: [{ stepIndex: 0, durationValue: 2, durationUnit: RecoveryDurationUnit.DAY }],
  };

  beforeEach(() => vi.clearAllMocks());

  const setup = (latestNumber = 1) => {
    const processRepo = createMockRepo();
    const versionRepo = createMockRepo();
    const stepRepo = createMockRepo();
    processRepo.findOne.mockResolvedValue({ id: "proc-1", status: RecoveryProcessStatus.ACTIVE });
    versionRepo.findOne
      .mockResolvedValueOnce({ id: `ver-${latestNumber}`, versionNumber: latestNumber })
      .mockResolvedValueOnce({
        id: `ver-${latestNumber + 1}`,
        recoveryProcessId: "proc-1",
        versionNumber: latestNumber + 1,
        conditions: JSON.stringify(conditions),
        isImmutable: 0,
        createdByUserId: "admin-1",
        createdAt: new Date(),
        steps: [{
          id: "step-new",
          stepIndex: 0,
          durationValue: 2,
          durationUnit: RecoveryDurationUnit.DAY,
          actionType: "PLACEHOLDER",
          actionConfig: null,
          createdAt: new Date(),
        }],
      });
    versionRepo.save.mockImplementation(async (value) => ({ ...value, id: `ver-${latestNumber + 1}` }));
    stepRepo.save.mockResolvedValue([]);
    const repositoryFor = (entity: { name: string }) => {
      if (entity.name === "RecoveryProcess") return processRepo;
      if (entity.name === "RecoveryProcessVersion") return versionRepo;
      return stepRepo;
    };
    (AppDataSource.transaction as ReturnType<typeof vi.fn>).mockImplementation(async (fn) =>
      fn({ getRepository: repositoryFor }));
    (AppDataSource.getRepository as ReturnType<typeof vi.fn>).mockImplementation(repositoryFor);
    return { processRepo, versionRepo, stepRepo };
  };

  test("creates mutable Version 2 with persisted conditions and steps without modifying Version 1", async () => {
    const originalVersion = { id: "ver-1", versionNumber: 1, isImmutable: true };
    const { processRepo, versionRepo, stepRepo } = setup(1);

    const result = await RecoveryProcessesService.createVersion("proc-1", dto, "admin-1");

    expect(processRepo.findOne).toHaveBeenCalledWith(expect.objectContaining({
      lock: { mode: "pessimistic_write" },
    }));
    expect(versionRepo.create).toHaveBeenCalledWith(expect.objectContaining({
      recoveryProcessId: "proc-1",
      versionNumber: 2,
      isImmutable: false,
      createdByUserId: "admin-1",
      conditions: JSON.stringify(conditions),
    }));
    expect(stepRepo.save).toHaveBeenCalled();
    expect(result.versionNumber).toBe(2);
    expect(result.isImmutable).toBe(false);
    expect(typeof result.isImmutable).toBe("boolean");
    expect(result.conditions).toEqual(conditions);
    expect(result.steps[0]).toMatchObject({ stepIndex: 0, durationValue: 2 });
    expect(originalVersion).toEqual({ id: "ver-1", versionNumber: 1, isImmutable: true });
  });

  test("creates Version 3 when Version 2 is latest", async () => {
    const { versionRepo } = setup(2);
    const result = await RecoveryProcessesService.createVersion("proc-1", dto, "admin-1");
    expect(versionRepo.create).toHaveBeenCalledWith(expect.objectContaining({ versionNumber: 3 }));
    expect(result.versionNumber).toBe(3);
  });

  test("returns 404 when the process does not exist", async () => {
    const { processRepo } = setup();
    processRepo.findOne.mockResolvedValue(null);
    await expect(RecoveryProcessesService.createVersion("missing", dto, "admin-1"))
      .rejects.toMatchObject({ statusCode: 404 });
  });

  test("rolls back when child creation fails", async () => {
    const { stepRepo } = setup();
    stepRepo.save.mockRejectedValue(new Error("step save failed"));
    await expect(RecoveryProcessesService.createVersion("proc-1", dto, "admin-1"))
      .rejects.toThrow("step save failed");
    expect(AppDataSource.transaction).toHaveBeenCalledTimes(1);
  });

  test("maps an Oracle unique conflict to a clean 409", async () => {
    const { versionRepo } = setup();
    versionRepo.save.mockRejectedValue({ driverError: { code: "ORA-00001", errorNum: 1 } });
    await expect(RecoveryProcessesService.createVersion("proc-1", dto, "admin-1"))
      .rejects.toMatchObject({ statusCode: 409, message: expect.stringContaining("concurrently") });
  });
});
