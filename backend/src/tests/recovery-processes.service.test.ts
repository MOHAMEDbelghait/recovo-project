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
        versions: [
          {
            versionNumber: 1,
            conditions: {
              type: "group",
              operator: RecoveryLogicalOperator.AND,
              children: [
                { type: "condition", field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.GTE, value: 1 },
              ],
            },
            steps: [{ stepIndex: 0, durationValue: 1, durationUnit: RecoveryDurationUnit.DAY }],
          },
        ],
      },
      null,
    );

    expect(mockRepo.save).toHaveBeenCalled();
    expect(result.name).toBe("Test");
    expect(result.versions).toHaveLength(1);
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

  test("higher priority process wins", async () => {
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
    expect(result).toBe("ver-2");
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
});

describe("RecoveryProcessInputSchema validation", () => {
  const baseVersion = (versionNumber: number) => ({
    versionNumber,
    conditions: {
      type: "group",
      operator: "AND",
      children: [{ type: "condition", field: "AMOUNT", operator: ">=", value: 1 }],
    },
    steps: [{ stepIndex: 0, durationValue: 1, durationUnit: "DAY", actionType: "PLACEHOLDER", actionConfig: null }],
  });

  const build = (versions: unknown[]) => ({
    name: "Test",
    versions,
  });

  test("rejects duplicate versionNumber within a process", () => {
    expect(() =>
      RecoveryProcessInputSchema.parse(build([baseVersion(1), baseVersion(1)])),
    ).toThrow();
  });

  test("rejects negative priority", () => {
    expect(() =>
      RecoveryProcessInputSchema.parse({ ...build([baseVersion(1)]), priority: -1 }),
    ).toThrow();
  });

  test("accepts a valid multi-process input", () => {
    expect(() =>
      RecoveryProcessInputSchema.parse(build([baseVersion(1), baseVersion(2)])),
    ).not.toThrow();
  });
});
