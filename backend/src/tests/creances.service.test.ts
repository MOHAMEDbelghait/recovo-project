import { Decimal } from "decimal.js";
import { vi } from "vitest";
import { AppDataSource } from "../config/data-source.js";
import { AUDIT_ACTIONS } from "../constants/auditActions.js";
import { Account } from "../entities/Account.js";
import { Client } from "../entities/Client.js";
import { Creance } from "../entities/Creance.js";
import { UserRole } from "../entities/User.js";
import { CreancesService } from "../modules/creances/creances.service.js";
import type { UpdateCreanceInput } from "../modules/creances/creances.types.js";
import { DEFAULT_RECOVERY_VERSION_ORDER } from "../constants/defaultRecoveryProcess.js";
import { audit } from "../utils/auditLogger.js";

vi.mock("../config/data-source.js", () => ({
  AppDataSource: {
    getRepository: vi.fn(),
    transaction: vi.fn(),
  },
}));

vi.mock("../utils/auditLogger.js", () => ({
  audit: vi.fn().mockResolvedValue(undefined),
}));

const mockClient = (): Client => {
  const client = new Client();
  client.id = "20000000-0000-0000-0000-000000000001";
  client.type = "INDIVIDUAL";
  client.lastName = "BENALI";
  client.firstName = "KARIM";
  client.organizationName = null;
  client.contactName = null;
  client.nameField1 = null;
  client.nameField2 = null;
  client.wilaya = null;
  client.createdAt = new Date();
  client.updatedAt = new Date();
  return client;
};

const mockAccount = (): Account => {
  const account = new Account();
  account.id = "10000000-0000-0000-0000-000000000001";
  account.clientId = mockClient().id;
  account.client = mockClient();
  account.custcode = "CUST001";
  account.phone = null;
  account.commercialCode = null;
  account.csGroup = null;
  account.accountActiveDate = null;
  account.accountSnapshotDeactDate = null;
  account.totalFactureRaw = null;
  account.totalFactureDp = null;
  account.totalFactureCo = null;
  account.paidInvoiceCount = null;
  account.totalGcRaw = null;
  account.createdAt = new Date();
  account.updatedAt = new Date();
  return account;
};

const mockCreance = (overrides: Partial<Creance> = {}): Creance => {
  const creance = new Creance();
  creance.id = "00000000-0000-0000-0000-000000000001";
  creance.accountId = mockAccount().id;
  creance.account = mockAccount();
  creance.assignedUserId = null;
  creance.amount = new Decimal(1000);
  creance.originalAmount = new Decimal(1000);
  creance.unpaidInvoiceCount = 1;
  creance.engagedAmount = new Decimal(0);
  creance.cardNum = null;
  creance.blacklistReason = null;
  creance.status = "PENDING";
  creance.writeOffReason = null;
  creance.writeOffAt = null;
  creance.lastSyncedAt = new Date();
  creance.recoveryProcessVersionId = DEFAULT_RECOVERY_VERSION_ORDER[3];
  creance.relanceStepIndex = 0;
  creance.relanceStepUpdatedAt = null;
  creance.reference = null;
  creance.createdAt = new Date();
  creance.updatedAt = new Date();
  Object.assign(creance, overrides);
  return creance;
};

const adminUser = {
  userId: "90000000-0000-0000-0000-000000000001",
  username: "adminuser",
  role: UserRole.ADMIN,
};

describe("CreancesService — write-off behavior", () => {
  const createMockRepo = () => ({
    findOne: vi.fn(),
    find: vi.fn(),
    findAndCount: vi.fn(),
    save: vi.fn(),
    update: vi.fn(),
    createQueryBuilder: vi.fn(),
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("update transitions to WRITTEN_OFF and sets reason + timestamp", async () => {
    const repo = createMockRepo();
    const saved: Creance[] = [];

    const existing = mockCreance({ status: "PENDING" });
    const detailCreance = mockCreance({
      status: "WRITTEN_OFF",
      writeOffReason: "CONFIRMED_FRAUD",
      writeOffAt: new Date("2026-08-20T00:00:00Z"),
    });

    repo.findOne
      .mockResolvedValueOnce(existing)
      .mockResolvedValueOnce(existing)
      .mockResolvedValueOnce(detailCreance)
      .mockResolvedValueOnce(detailCreance);

    repo.save.mockImplementation((c: Creance) => {
      saved.push(c);
      return Promise.resolve(c);
    });

    vi.mocked(AppDataSource.getRepository).mockReturnValue(repo as unknown as ReturnType<typeof AppDataSource.getRepository>);

    const dto: UpdateCreanceInput = {
      status: "WRITTEN_OFF",
      writeOffReason: "CONFIRMED_FRAUD",
    };

    await CreancesService.update(adminUser, existing.id, dto);

    expect(saved).toHaveLength(1);
    expect(saved[0].status).toBe("WRITTEN_OFF");
    expect(saved[0].writeOffReason).toBe("CONFIRMED_FRAUD");
    expect(saved[0].writeOffAt).toBeInstanceOf(Date);
  });

  test("update fires both CREANCE_STATUS_CHANGED and WRITE_OFF_APPLIED audits", async () => {
    const repo = createMockRepo();
    const existing = mockCreance({ status: "PENDING" });
    const detailCreance = mockCreance({
      status: "WRITTEN_OFF",
      writeOffReason: "DECEASED",
      writeOffAt: new Date(),
    });

    repo.findOne
      .mockResolvedValueOnce(existing)
      .mockResolvedValueOnce(existing)
      .mockResolvedValueOnce(detailCreance)
      .mockResolvedValueOnce(detailCreance);
    repo.save.mockResolvedValue(detailCreance);

    vi.mocked(AppDataSource.getRepository).mockReturnValue(repo as unknown as ReturnType<typeof AppDataSource.getRepository>);

    const dto: UpdateCreanceInput = { status: "WRITTEN_OFF", writeOffReason: "DECEASED" };
    await CreancesService.update(adminUser, existing.id, dto);

    const calls = vi.mocked(audit).mock.calls;
    const actions = calls.map((call) => call[0].action);
    expect(actions).toContain(AUDIT_ACTIONS.CREANCE_STATUS_CHANGED);
    expect(actions).toContain(AUDIT_ACTIONS.WRITE_OFF_APPLIED);

    const writeOffCall = calls.find((call) => call[0].action === AUDIT_ACTIONS.WRITE_OFF_APPLIED);
    expect(writeOffCall?.[0].payload).toMatchObject({ reason: "DECEASED" });
  });

  test("update away from WRITTEN_OFF is rejected — terminal statuses cannot be reopened", async () => {
    const repo = createMockRepo();
    const writtenOffAt = new Date("2026-01-01T00:00:00Z");
    const existing = mockCreance({
      status: "WRITTEN_OFF",
      writeOffReason: "NO_CONTACT_OR_FILES",
      writeOffAt: writtenOffAt,
    });

    // canAccessCreance check (admin bypass) + the actual creance load.
    repo.findOne
      .mockResolvedValueOnce({ id: existing.id })
      .mockResolvedValueOnce(existing);

    vi.mocked(AppDataSource.getRepository).mockReturnValue(repo as unknown as ReturnType<typeof AppDataSource.getRepository>);

    const dto: UpdateCreanceInput = { status: "IN_PROGRESS" };
    await expect(
      CreancesService.update(adminUser, existing.id, dto),
    ).rejects.toThrow("Status transition from WRITTEN_OFF to IN_PROGRESS is not allowed");

    // The save must never have been called — the transition was rejected
    // before any mutation.
    expect(repo.save).not.toHaveBeenCalled();
  });

  test("WRITTEN_OFF → WRITTEN_OFF (re-write-off) is rejected with 403", async () => {
    const repo = createMockRepo();
    const existing = mockCreance({
      status: "WRITTEN_OFF",
      writeOffReason: "NO_CONTACT_OR_FILES",
      writeOffAt: new Date("2026-01-01T00:00:00Z"),
    });

    repo.findOne
      .mockResolvedValueOnce({ id: existing.id })
      .mockResolvedValueOnce(existing);

    vi.mocked(AppDataSource.getRepository).mockReturnValue(repo as unknown as ReturnType<typeof AppDataSource.getRepository>);

    const dto: UpdateCreanceInput = { status: "WRITTEN_OFF", writeOffReason: "DECEASED" };
    await expect(
      CreancesService.update(adminUser, existing.id, dto),
    ).rejects.toThrow("Créance is already WRITTEN_OFF — re-write-off is not allowed");

    expect(repo.save).not.toHaveBeenCalled();
  });
});

describe("CreancesService — assignment behavior", () => {
  const createMockRepo = () => ({
    findOne: vi.fn(),
    find: vi.fn(),
    findAndCount: vi.fn(),
    save: vi.fn(),
    update: vi.fn(),
    createQueryBuilder: vi.fn(),
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("assign updates assignedUserId and audits the change", async () => {
    const repo = createMockRepo();
    const creance = mockCreance({ assignedUserId: null });
    const targetUser = { id: "70000000-0000-0000-0000-000000000001", isActive: true };

    repo.findOne
      .mockResolvedValueOnce(creance)
      .mockResolvedValueOnce(targetUser);
    repo.save.mockResolvedValue({ ...creance, assignedUserId: targetUser.id });

    vi.mocked(AppDataSource.getRepository).mockReturnValue(repo as unknown as ReturnType<typeof AppDataSource.getRepository>);

    await CreancesService.assign(creance.id, targetUser.id, adminUser);

    expect(repo.save).toHaveBeenCalledWith(
      expect.objectContaining({ assignedUserId: targetUser.id }),
    );

    const calls = vi.mocked(audit).mock.calls;
    const reassignedCall = calls.find((call) => call[0].action === AUDIT_ACTIONS.CREANCE_REASSIGNED);
    expect(reassignedCall?.[0].payload).toMatchObject({
      previousAssignedUserId: null,
      newAssignedUserId: targetUser.id,
    });
  });

  test("assign rejects inactive target user", async () => {
    const repo = createMockRepo();
    const creance = mockCreance();
    const inactiveUser = { id: "70000000-0000-0000-0000-000000000001", isActive: false };

    repo.findOne
      .mockResolvedValueOnce(creance)
      .mockResolvedValueOnce(inactiveUser);

    vi.mocked(AppDataSource.getRepository).mockReturnValue(repo as unknown as ReturnType<typeof AppDataSource.getRepository>);

    await expect(CreancesService.assign(creance.id, inactiveUser.id, adminUser)).rejects.toThrow(
      "User is inactive and cannot be assigned créances",
    );
  });

  test("bulkAssign assigns multiple créances atomically", async () => {
    const repo = createMockRepo();
    const targetUser = { id: "70000000-0000-0000-0000-000000000001", isActive: true };
    const creance1 = mockCreance({ id: "00000000-0000-0000-0000-000000000001", assignedUserId: null });
    const creance2 = mockCreance({ id: "00000000-0000-0000-0000-000000000002", assignedUserId: "80000000-0000-0000-0000-000000000001" });

    repo.findOne.mockResolvedValue(targetUser);
    repo.find.mockResolvedValue([creance1, creance2]);
    repo.save.mockResolvedValue([{ ...creance1, assignedUserId: targetUser.id }, { ...creance2, assignedUserId: targetUser.id }]);

    vi.mocked(AppDataSource.getRepository).mockReturnValue(repo as unknown as ReturnType<typeof AppDataSource.getRepository>);

    const mockManager = { getRepository: vi.fn().mockReturnValue(repo) };
    vi.mocked(AppDataSource.transaction).mockImplementation(async (callback) => callback(mockManager));

    const result = await CreancesService.bulkAssign(
      { creanceIds: [creance1.id, creance2.id], assignedUserId: targetUser.id },
      adminUser,
    );

    expect(result).toEqual({ requested: 2, assigned: 2 });
    expect(repo.save).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ id: creance1.id, assignedUserId: targetUser.id }),
        expect.objectContaining({ id: creance2.id, assignedUserId: targetUser.id }),
      ]),
    );

    const calls = vi.mocked(audit).mock.calls;
    const bulkCall = calls.find((call) => call[0].action === AUDIT_ACTIONS.BULK_CREANCE_REASSIGNED);
    expect(bulkCall?.[0].payload).toMatchObject({
      assignedUserId: targetUser.id,
      creanceIds: [creance1.id, creance2.id],
    });
  });

  test("bulkAssign fails atomically when one créance is missing", async () => {
    const repo = createMockRepo();
    const targetUser = { id: "70000000-0000-0000-0000-000000000001", isActive: true };
    const existingCreance = mockCreance({ id: "00000000-0000-0000-0000-000000000001" });

    repo.findOne.mockResolvedValue(targetUser);
    // Only one of two requested IDs exists.
    repo.find.mockResolvedValue([existingCreance]);

    vi.mocked(AppDataSource.getRepository).mockReturnValue(repo as unknown as ReturnType<typeof AppDataSource.getRepository>);

    const mockManager = { getRepository: vi.fn().mockReturnValue(repo) };
    vi.mocked(AppDataSource.transaction).mockImplementation(async (callback) => callback(mockManager));

    await expect(
      CreancesService.bulkAssign(
        {
          creanceIds: [existingCreance.id, "00000000-0000-0000-0000-000000000002"],
          assignedUserId: targetUser.id,
        },
        adminUser,
      ),
    ).rejects.toThrow("One or more créances not found");

    expect(repo.save).not.toHaveBeenCalled();
  });

  test("bulkAssign fails when target user is inactive", async () => {
    const repo = createMockRepo();
    const inactiveUser = { id: "70000000-0000-0000-0000-000000000001", isActive: false };

    repo.findOne.mockResolvedValue(inactiveUser);

    vi.mocked(AppDataSource.getRepository).mockReturnValue(repo as unknown as ReturnType<typeof AppDataSource.getRepository>);

    await expect(
      CreancesService.bulkAssign(
        { creanceIds: [mockCreance().id], assignedUserId: inactiveUser.id },
        adminUser,
      ),
    ).rejects.toThrow("User is inactive and cannot be assigned créances");

    expect(AppDataSource.transaction).not.toHaveBeenCalled();
  });
});

describe("CreancesService — atFinalStep query builder path", () => {
  const createMockQueryBuilder = () => {
    const qb: Record<string, ReturnType<typeof vi.fn>> = {
      leftJoinAndSelect: vi.fn(),
      where: vi.fn(),
      andWhere: vi.fn(),
      orderBy: vi.fn(),
      addOrderBy: vi.fn(),
      skip: vi.fn(),
      take: vi.fn(),
      getManyAndCount: vi.fn().mockResolvedValue([[], 0]),
    };
    // All chainable methods return the same builder instance.
    for (const key of Object.keys(qb)) {
      if (key !== "getManyAndCount") {
        qb[key].mockReturnValue(qb);
      }
    }
    return qb;
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  // Regression test for ORA-00904 "invalid identifier": TypeORM's raw-condition
  // alias replacement (replacePropertyNamesForTheWholeQuery) greedily captures
  // everything up to the next space/=/(/),/end-of-string when resolving an
  // "alias.property" reference — including a trailing newline if that
  // reference is the last token on its line. That silently breaks the
  // replacement, leaving the raw property name unqualified/unescaped, which
  // Oracle then uppercases and fails to find. Every alias.property reference
  // in the raw predicate must be followed by a space/operator on the same
  // line rather than sitting at end-of-line.
  test("listAtFinalStep predicate keeps every alias.property reference off end-of-line", async () => {
    const repo = {
      findOne: vi.fn(),
      find: vi.fn(),
      findAndCount: vi.fn(),
      save: vi.fn(),
      update: vi.fn(),
      createQueryBuilder: vi.fn(),
    };
    const qb = createMockQueryBuilder();
    repo.createQueryBuilder.mockReturnValue(qb);
    vi.mocked(AppDataSource.getRepository).mockReturnValue(repo as unknown as ReturnType<typeof AppDataSource.getRepository>);

    await CreancesService.list(adminUser, {
      page: 1,
      limit: 10,
      atFinalStep: true,
    } as never);

    expect(qb.where).toHaveBeenCalledTimes(1);
    const [predicate] = qb.where.mock.calls[0] as [string, Record<string, unknown>];

    expect(predicate).toMatch(/creance\."?recoveryProcessVersionId"?/);
    expect(predicate).toContain("recovery_process_steps");
    expect(predicate).not.toContain("creance.amount");
    expect(predicate).not.toContain("account.phone");

    for (const line of predicate.split("\n")) {
      const trimmed = line.trimEnd();
      if (!trimmed) continue;
      // No line may end with an unterminated "alias.property" reference —
      // every such reference must be followed by something (e.g. " = CASE")
      // on the same line so TypeORM's regex doesn't swallow the line break.
      expect(trimmed).not.toMatch(/[A-Za-z_][A-Za-z0-9_]*\.[A-Za-z_][A-Za-z0-9_]*$/);
    }
  });

  test("excludes every terminal status and DISPUTED from the final-step queue", async () => {
    const repo = {
      findOne: vi.fn(),
      find: vi.fn(),
      findAndCount: vi.fn(),
      save: vi.fn(),
      update: vi.fn(),
      createQueryBuilder: vi.fn(),
    };
    const qb = createMockQueryBuilder();
    repo.createQueryBuilder.mockReturnValue(qb);
    vi.mocked(AppDataSource.getRepository).mockReturnValue(repo as unknown as ReturnType<typeof AppDataSource.getRepository>);

    await CreancesService.list(adminUser, {
      page: 1,
      limit: 10,
      atFinalStep: true,
    } as never);

    expect(qb.andWhere).toHaveBeenCalledWith(
      "creance.status NOT IN (:...resolvedStatuses)",
      { resolvedStatuses: ["PAID", "UNRECOVERED", "WRITTEN_OFF", "DISPUTED"] },
    );
  });
});

describe("CreancesService — search query builder path", () => {
  const userA = {
    userId: "10000000-0000-0000-0000-000000000001",
    username: "user_a",
    role: UserRole.USER,
  };

  const createMockQueryBuilder = () => {
    const calls: Record<string, unknown[][]> = {};
    const pushCall = (name: string, args: unknown[]) => {
      calls[name] = calls[name] ?? [];
      calls[name].push(args);
    };

    const qb = {
      leftJoinAndSelect: vi.fn(() => qb),
      select: vi.fn(() => qb),
      where: vi.fn((...args: unknown[]) => {
        pushCall("where", args);
        return qb;
      }),
      andWhere: vi.fn((...args: unknown[]) => {
        pushCall("andWhere", args);
        return qb;
      }),
      orderBy: vi.fn(() => qb),
      addOrderBy: vi.fn(() => qb),
      skip: vi.fn(() => qb),
      take: vi.fn(() => qb),
      getManyAndCount: vi.fn().mockResolvedValue([[], 0]),
      getCalls: () => calls,
    };
    return qb;
  };

  const findSearchAndWhereCall = (calls: Record<string, unknown[][]>) =>
    (calls.andWhere ?? []).find(
      (call) =>
        typeof call[0] === "string" &&
        call[0].includes("UPPER(account.custcode)"),
    );

  const findFilterAndWhereCall = (calls: Record<string, unknown[][]>, text: string) =>
    (calls.andWhere ?? []).find(
      (call) => typeof call[0] === "string" && call[0].includes(text),
    );

  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("list with no search uses the existing findAndCount path", async () => {
    const repo = {
      findOne: vi.fn(),
      find: vi.fn(),
      findAndCount: vi.fn().mockResolvedValue([[], 0]),
      save: vi.fn(),
      update: vi.fn(),
      createQueryBuilder: vi.fn(),
    };
    vi.mocked(AppDataSource.getRepository).mockReturnValue(repo as unknown as ReturnType<typeof AppDataSource.getRepository>);

    await CreancesService.list(adminUser, { page: 1, limit: 10 });

    expect(repo.findAndCount).toHaveBeenCalledTimes(1);
    expect(repo.createQueryBuilder).not.toHaveBeenCalled();
  });

  test("all-assigned scope excludes unassigned creances on the standard list path", async () => {
    const repo = {
      findOne: vi.fn(),
      find: vi.fn(),
      findAndCount: vi.fn().mockResolvedValue([[], 0]),
      save: vi.fn(),
      update: vi.fn(),
      createQueryBuilder: vi.fn(),
    };
    vi.mocked(AppDataSource.getRepository).mockReturnValue(repo as unknown as ReturnType<typeof AppDataSource.getRepository>);

    await CreancesService.list(adminUser, { page: 1, limit: 10, assignmentScope: "all-assigned" });

    const options = repo.findAndCount.mock.calls[0][0];
    expect(options.where.assignedUserId).toEqual(expect.objectContaining({ _type: "not" }));
  });

  test("search by custcode uses the QueryBuilder path", async () => {
    const qb = createMockQueryBuilder();
    const repo = {
      findOne: vi.fn(),
      find: vi.fn(),
      findAndCount: vi.fn(),
      save: vi.fn(),
      update: vi.fn(),
      createQueryBuilder: vi.fn().mockReturnValue(qb),
    };
    vi.mocked(AppDataSource.getRepository).mockReturnValue(repo as unknown as ReturnType<typeof AppDataSource.getRepository>);

    await CreancesService.list(adminUser, { page: 1, limit: 10, search: "CUST001" });

    expect(repo.createQueryBuilder).toHaveBeenCalledTimes(1);
    const searchCall = findSearchAndWhereCall(qb.getCalls());
    expect(searchCall).toBeDefined();
    expect(searchCall![0]).toContain("account.custcode");
    expect(searchCall![1]).toEqual({ search: "%CUST001%" });
  });

  test("search by créance reference is covered", async () => {
    const qb = createMockQueryBuilder();
    const repo = {
      findOne: vi.fn(),
      find: vi.fn(),
      findAndCount: vi.fn(),
      save: vi.fn(),
      update: vi.fn(),
      createQueryBuilder: vi.fn().mockReturnValue(qb),
    };
    vi.mocked(AppDataSource.getRepository).mockReturnValue(repo as unknown as ReturnType<typeof AppDataSource.getRepository>);

    await CreancesService.list(adminUser, { page: 1, limit: 10, search: "REF-123" });

    const searchCall = findSearchAndWhereCall(qb.getCalls());
    expect(searchCall![0]).toContain("creance.reference");
  });

  test("search by client name is covered", async () => {
    const qb = createMockQueryBuilder();
    const repo = {
      findOne: vi.fn(),
      find: vi.fn(),
      findAndCount: vi.fn(),
      save: vi.fn(),
      update: vi.fn(),
      createQueryBuilder: vi.fn().mockReturnValue(qb),
    };
    vi.mocked(AppDataSource.getRepository).mockReturnValue(repo as unknown as ReturnType<typeof AppDataSource.getRepository>);

    await CreancesService.list(adminUser, { page: 1, limit: 10, search: "Techno" });

    const searchCall = findSearchAndWhereCall(qb.getCalls());
    expect(searchCall![0]).toContain("client.organizationName");
    expect(searchCall![0]).toContain("client.lastName");
    expect(searchCall![0]).toContain("client.firstName");
  });

  test("search by client registry number is covered", async () => {
    const qb = createMockQueryBuilder();
    const repo = {
      findOne: vi.fn(),
      find: vi.fn(),
      findAndCount: vi.fn(),
      save: vi.fn(),
      update: vi.fn(),
      createQueryBuilder: vi.fn().mockReturnValue(qb),
    };
    vi.mocked(AppDataSource.getRepository).mockReturnValue(repo as unknown as ReturnType<typeof AppDataSource.getRepository>);

    await CreancesService.list(adminUser, { page: 1, limit: 10, search: "16/00-0012345B19" });

    const searchCall = findSearchAndWhereCall(qb.getCalls());
    expect(searchCall![0]).toContain("client.registryNumber");
  });

  test("search is case-insensitive via UPPER", async () => {
    const qb = createMockQueryBuilder();
    const repo = {
      findOne: vi.fn(),
      find: vi.fn(),
      findAndCount: vi.fn(),
      save: vi.fn(),
      update: vi.fn(),
      createQueryBuilder: vi.fn().mockReturnValue(qb),
    };
    vi.mocked(AppDataSource.getRepository).mockReturnValue(repo as unknown as ReturnType<typeof AppDataSource.getRepository>);

    await CreancesService.list(adminUser, { page: 1, limit: 10, search: "Acc-001" });

    const searchCall = findSearchAndWhereCall(qb.getCalls());
    expect(searchCall![0]).toContain("UPPER(account.custcode)");
  });

  test("search combined with status filter applies both conditions", async () => {
    const qb = createMockQueryBuilder();
    const repo = {
      findOne: vi.fn(),
      find: vi.fn(),
      findAndCount: vi.fn(),
      save: vi.fn(),
      update: vi.fn(),
      createQueryBuilder: vi.fn().mockReturnValue(qb),
    };
    vi.mocked(AppDataSource.getRepository).mockReturnValue(repo as unknown as ReturnType<typeof AppDataSource.getRepository>);

    await CreancesService.list(adminUser, {
      page: 1,
      limit: 10,
      search: "ACC-001",
      status: "IN_PROGRESS",
    });

    const calls = qb.getCalls();
    expect(findSearchAndWhereCall(calls)).toBeDefined();
    expect(findFilterAndWhereCall(calls, "creance.status")).toBeDefined();
  });

  test("all-assigned scope excludes unassigned creances on the QueryBuilder path", async () => {
    const qb = createMockQueryBuilder();
    const repo = {
      findOne: vi.fn(),
      find: vi.fn(),
      findAndCount: vi.fn(),
      save: vi.fn(),
      update: vi.fn(),
      createQueryBuilder: vi.fn().mockReturnValue(qb),
    };
    vi.mocked(AppDataSource.getRepository).mockReturnValue(repo as unknown as ReturnType<typeof AppDataSource.getRepository>);

    await CreancesService.list(adminUser, {
      page: 1,
      limit: 10,
      search: "ACC-001",
      assignmentScope: "all-assigned",
    });

    expect(findFilterAndWhereCall(qb.getCalls(), "creance.assignedUserId IS NOT NULL")).toBeDefined();
  });

  test("search combined with assignment filter applies both conditions", async () => {
    const qb = createMockQueryBuilder();
    const repo = {
      findOne: vi.fn(),
      find: vi.fn(),
      findAndCount: vi.fn(),
      save: vi.fn(),
      update: vi.fn(),
      createQueryBuilder: vi.fn().mockReturnValue(qb),
    };
    vi.mocked(AppDataSource.getRepository).mockReturnValue(repo as unknown as ReturnType<typeof AppDataSource.getRepository>);

    await CreancesService.list(adminUser, {
      page: 1,
      limit: 10,
      search: "ACC-001",
      unassigned: true,
    });

    const calls = qb.getCalls();
    expect(findSearchAndWhereCall(calls)).toBeDefined();
    expect(findFilterAndWhereCall(calls, "creance.assignedUserId IS NULL")).toBeDefined();
  });

  test("USER search is scoped to their own assigned créances", async () => {
    const qb = createMockQueryBuilder();
    const repo = {
      findOne: vi.fn(),
      find: vi.fn(),
      findAndCount: vi.fn(),
      save: vi.fn(),
      update: vi.fn(),
      createQueryBuilder: vi.fn().mockReturnValue(qb),
    };
    vi.mocked(AppDataSource.getRepository).mockReturnValue(repo as unknown as ReturnType<typeof AppDataSource.getRepository>);

    await CreancesService.list(userA, { page: 1, limit: 10, search: "ACC-001" });

    const scopedCall = findFilterAndWhereCall(qb.getCalls(), "creance.assignedUserId = :scopedUserId");
    expect(scopedCall).toBeDefined();
    expect(scopedCall![1]).toEqual({ scopedUserId: userA.userId });
  });

  test("ADMIN search is not scoped to a specific user", async () => {
    const qb = createMockQueryBuilder();
    const repo = {
      findOne: vi.fn(),
      find: vi.fn(),
      findAndCount: vi.fn(),
      save: vi.fn(),
      update: vi.fn(),
      createQueryBuilder: vi.fn().mockReturnValue(qb),
    };
    vi.mocked(AppDataSource.getRepository).mockReturnValue(repo as unknown as ReturnType<typeof AppDataSource.getRepository>);

    await CreancesService.list(adminUser, { page: 1, limit: 10, search: "ACC-001" });

    const scopedCall = findFilterAndWhereCall(qb.getCalls(), ":scopedUserId");
    expect(scopedCall).toBeUndefined();
  });

  test("pagination totals reflect the search result", async () => {
    const qb = createMockQueryBuilder();
    qb.getManyAndCount.mockResolvedValue([
      [
        {
          id: "00000000-0000-0000-0000-000000000001",
          assignedUserId: null,
          amount: new Decimal(1000),
          originalAmount: new Decimal(1000),
          unpaidInvoiceCount: 1,
          engagedAmount: new Decimal(0),
          cardNum: null,
          blacklistReason: null,
          status: "PENDING",
          writeOffReason: null,
          writeOffAt: null,
          lastSyncedAt: new Date(),
          createdAt: new Date(),
          updatedAt: new Date(),
          account: {
            id: "10000000-0000-0000-0000-000000000001",
            custcode: "CUST001",
            phone: null,
            client: {
              id: "20000000-0000-0000-0000-000000000001",
              type: "INDIVIDUAL",
              lastName: "BENALI",
              firstName: "KARIM",
              organizationName: null,
              contactName: null,
              nameField1: null,
              nameField2: null,
            },
          },
        },
      ],
      1,
    ]);

    const repo = {
      findOne: vi.fn(),
      find: vi.fn(),
      findAndCount: vi.fn(),
      save: vi.fn(),
      update: vi.fn(),
      createQueryBuilder: vi.fn().mockReturnValue(qb),
    };
    vi.mocked(AppDataSource.getRepository).mockReturnValue(repo as unknown as ReturnType<typeof AppDataSource.getRepository>);

    const result = await CreancesService.list(adminUser, {
      page: 1,
      limit: 10,
      search: "CUST001",
    });

    expect(result.total).toBe(1);
    expect(result.items).toHaveLength(1);
  });

  test("search with no matching result returns an empty paginated result", async () => {
    const qb = createMockQueryBuilder();
    const repo = {
      findOne: vi.fn(),
      find: vi.fn(),
      findAndCount: vi.fn(),
      save: vi.fn(),
      update: vi.fn(),
      createQueryBuilder: vi.fn().mockReturnValue(qb),
    };
    vi.mocked(AppDataSource.getRepository).mockReturnValue(repo as unknown as ReturnType<typeof AppDataSource.getRepository>);

    const result = await CreancesService.list(adminUser, {
      page: 1,
      limit: 10,
      search: "no-match-xyz",
    });

    expect(result.items).toEqual([]);
    expect(result.total).toBe(0);
  });
});
