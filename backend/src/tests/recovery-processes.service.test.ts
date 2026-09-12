import { vi, describe, test, expect, beforeEach } from "vitest";
import { AppDataSource } from "../config/data-source.js";
import { RecoveryProcessesService } from "../modules/recovery-processes/recovery-processes.service.js";
import { selectDefaultRecoveryVersion } from "../modules/recovery-processes/recovery-processes.selector.js";
import {
  RecoveryConditionField,
  RecoveryConditionOperator,
  RecoveryLogicalOperator,
  RecoveryDurationUnit,
  RecoveryProcessStatus,
} from "../constants/recoveryProcess.js";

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

describe("selectDefaultRecoveryVersion — activation semantics", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("selects a version from an ACTIVE default process", async () => {
    const mockRepo = createMockRepo();
    mockRepo.findOne.mockResolvedValue({
      id: "proc-1",
      name: "Default Recovery",
      status: RecoveryProcessStatus.ACTIVE,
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
    });
    (AppDataSource.getRepository as ReturnType<typeof vi.fn>).mockReturnValue(mockRepo);

    const result = await selectDefaultRecoveryVersion({ amount: 100, unpaidInvoiceCount: 0 });

    expect(result).toBe("ver-1");
  });

  test("returns null when the default process is INACTIVE", async () => {
    const mockRepo = createMockRepo();
    mockRepo.findOne.mockResolvedValue(null);
    (AppDataSource.getRepository as ReturnType<typeof vi.fn>).mockReturnValue(mockRepo);

    const result = await selectDefaultRecoveryVersion({ amount: 100, unpaidInvoiceCount: 0 });

    expect(result).toBeNull();
  });
});
