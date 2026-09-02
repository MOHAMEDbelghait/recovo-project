import { vi } from "vitest";
import { AppDataSource } from "../config/data-source.js";
import { UserRole } from "../entities/User.js";
import { ClientsService } from "../modules/clients/clients.service.js";

vi.mock("../config/data-source.js", () => ({
  AppDataSource: {
    getRepository: vi.fn(),
  },
}));

const adminUser = {
  userId: "90000000-0000-0000-0000-000000000001",
  username: "adminuser",
  role: UserRole.ADMIN,
};

const regularUser = {
  userId: "10000000-0000-0000-0000-000000000001",
  username: "regularuser",
  role: UserRole.USER,
};

const createMockQueryBuilder = () => {
  const calls: Record<string, unknown[][]> = {};
  const pushCall = (name: string, args: unknown[]) => {
    calls[name] = calls[name] ?? [];
    calls[name].push(args);
  };

  const qb = {
    where: vi.fn((...args: unknown[]) => {
      pushCall("where", args);
      return qb;
    }),
    andWhere: vi.fn((...args: unknown[]) => {
      pushCall("andWhere", args);
      return qb;
    }),
    innerJoin: vi.fn(() => qb),
    select: vi.fn(() => qb),
    addSelect: vi.fn(() => qb),
    groupBy: vi.fn((...args: unknown[]) => {
      pushCall("groupBy", args);
      return qb;
    }),
    addGroupBy: vi.fn(() => qb),
    having: vi.fn((...args: unknown[]) => {
      pushCall("having", args);
      return qb;
    }),
    orderBy: vi.fn(() => qb),
    addOrderBy: vi.fn(() => qb),
    offset: vi.fn(() => qb),
    limit: vi.fn(() => qb),
    clone: vi.fn(() => qb),
    setParameter: vi.fn((...args: unknown[]) => {
      pushCall("setParameter", args);
      return qb;
    }),
    getRawMany: vi.fn().mockResolvedValue([]),
    getCount: vi.fn().mockResolvedValue(0),
    getCalls: () => calls,
  };

  return qb;
};

const makeRawClientRow = (overrides: Record<string, unknown> = {}) => ({
  id: "00000000-0000-0000-0000-000000000001",
  type: "ORGANIZATION",
  lastName: null,
  firstName: null,
  organizationName: "SARL TECHNO DISTRIBUTION",
  contactName: null,
  nameField1: null,
  nameField2: null,
  registryNumber: "16/00-0012345B19",
  wilaya: "Alger",
  address: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  computedTotal: "145230.50",
  accountCount: 1,
  ...overrides,
});

const findSearchAndWhereCall = (calls: Record<string, unknown[][]>) =>
  (calls.andWhere ?? []).find(
    (call) =>
      typeof call[0] === "string" &&
      call[0].includes("UPPER(client.organizationName)"),
  );

describe("ClientsService — list search", () => {
  let qb: ReturnType<typeof createMockQueryBuilder>;

  beforeEach(() => {
    qb = createMockQueryBuilder();
    vi.mocked(AppDataSource.getRepository).mockReturnValue({
      createQueryBuilder: vi.fn().mockReturnValue(qb),
    } as unknown as ReturnType<typeof AppDataSource.getRepository>);
    vi.clearAllMocks();
  });

  test("GET /clients without search still works", async () => {
    const result = await ClientsService.list(adminUser, { page: 1, limit: 20 });

    expect(result.items).toEqual([]);
    expect(result.total).toBe(0);
    expect(result.page).toBe(1);
    expect(result.limit).toBe(20);
    expect(findSearchAndWhereCall(qb.getCalls())).toBeUndefined();
  });

  test("search by organization name adds a client fields predicate", async () => {
    await ClientsService.list(adminUser, { page: 1, limit: 20, search: "Techno" });

    const searchCall = findSearchAndWhereCall(qb.getCalls());
    expect(searchCall).toBeDefined();
    expect(searchCall![0]).toContain("client.organizationName");
    expect(searchCall![1]).toEqual({ search: "%Techno%" });
  });

  test("search by individual last name is covered by the predicate", async () => {
    await ClientsService.list(adminUser, { page: 1, limit: 20, search: "BENALI" });

    const searchCall = findSearchAndWhereCall(qb.getCalls());
    expect(searchCall).toBeDefined();
    expect(searchCall![0]).toContain("client.lastName");
  });

  test("search by individual first name is covered by the predicate", async () => {
    await ClientsService.list(adminUser, { page: 1, limit: 20, search: "KARIM" });

    const searchCall = findSearchAndWhereCall(qb.getCalls());
    expect(searchCall).toBeDefined();
    expect(searchCall![0]).toContain("client.firstName");
  });

  test("search by registry number is covered by the predicate", async () => {
    await ClientsService.list(adminUser, { page: 1, limit: 20, search: "16/00-0012345B19" });

    const searchCall = findSearchAndWhereCall(qb.getCalls());
    expect(searchCall).toBeDefined();
    expect(searchCall![0]).toContain("client.registryNumber");
  });

  test("search is case-insensitive via UPPER", async () => {
    await ClientsService.list(adminUser, { page: 1, limit: 20, search: "TeChNo" });

    const searchCall = findSearchAndWhereCall(qb.getCalls());
    expect(searchCall![0]).toContain("UPPER(client.organizationName)");
    expect(searchCall![0]).toContain("UPPER(client.lastName)");
  });

  test("search combined with an existing filter applies both conditions", async () => {
    await ClientsService.list(adminUser, {
      page: 1,
      limit: 20,
      search: "Techno",
      wilaya: "Alger",
    });

    const calls = qb.getCalls();
    const searchCall = findSearchAndWhereCall(calls);
    const wilayaCall = (calls.andWhere ?? []).find(
      (call) => typeof call[0] === "string" && call[0].includes("client.wilaya"),
    );
    expect(searchCall).toBeDefined();
    expect(wilayaCall).toBeDefined();
    expect(wilayaCall![1]).toEqual({ wilaya: "Alger" });
  });

  test("search with no matching result returns an empty paginated result", async () => {
    qb.getRawMany.mockResolvedValue([]);
    qb.getCount.mockResolvedValue(0);

    const result = await ClientsService.list(adminUser, {
      page: 1,
      limit: 20,
      search: "no-match-xyz",
    });

    expect(result.items).toEqual([]);
    expect(result.total).toBe(0);
  });

  test("pagination totals reflect the search result", async () => {
    qb.getRawMany.mockResolvedValue([makeRawClientRow(), makeRawClientRow()]);
    qb.getCount.mockResolvedValue(2);

    const result = await ClientsService.list(adminUser, {
      page: 1,
      limit: 20,
      search: "Techno",
    });

    expect(result.total).toBe(2);
    expect(result.items).toHaveLength(2);
  });

  test("USER search is scoped to assigned créances", async () => {
    await ClientsService.list(regularUser, { page: 1, limit: 20, search: "Techno" });

    const calls = qb.getCalls();
    expect(calls.setParameter?.some((args) => args[0] === "userId")).toBe(true);
    expect(findSearchAndWhereCall(calls)).toBeDefined();
  });
});

describe("ClientsService — type and minAmount filters", () => {
  let qb: ReturnType<typeof createMockQueryBuilder>;

  beforeEach(() => {
    qb = createMockQueryBuilder();
    vi.mocked(AppDataSource.getRepository).mockReturnValue({
      createQueryBuilder: vi.fn().mockReturnValue(qb),
    } as unknown as ReturnType<typeof AppDataSource.getRepository>);
    vi.clearAllMocks();
  });

  const findTypeAndWhereCall = (calls: Record<string, unknown[][]>) =>
    (calls.andWhere ?? []).find(
      (call) => typeof call[0] === "string" && call[0].includes("client.type"),
    );

  test("type filter adds a client.type predicate", async () => {
    await ClientsService.list(adminUser, {
      page: 1,
      limit: 20,
      type: "ORGANIZATION",
    });

    const typeCall = findTypeAndWhereCall(qb.getCalls());
    expect(typeCall).toBeDefined();
    expect(typeCall![1]).toEqual({ type: "ORGANIZATION" });
  });

  test("no type filter when omitted", async () => {
    await ClientsService.list(adminUser, { page: 1, limit: 20 });

    expect(findTypeAndWhereCall(qb.getCalls())).toBeUndefined();
  });

  test("minAmount filter adds a HAVING clause on the aggregate computedTotal", async () => {
    await ClientsService.list(adminUser, {
      page: 1,
      limit: 20,
      minAmount: 500_000,
    });

    const calls = qb.getCalls();
    const havingCall = (calls.having ?? [])[0];
    expect(havingCall).toBeDefined();
    expect(havingCall[0]).toContain("SUM(cr.amount)");
    expect(havingCall[1]).toEqual({ minAmount: 500_000 });
  });

  test("no HAVING clause when minAmount is omitted", async () => {
    await ClientsService.list(adminUser, { page: 1, limit: 20 });

    expect(qb.getCalls().having).toBeUndefined();
  });

  test("minAmount total count uses a grouped-by-client query, not the plain count", async () => {
    qb.getRawMany.mockResolvedValue([{ id: "a" }, { id: "b" }]);

    const result = await ClientsService.list(adminUser, {
      page: 1,
      limit: 20,
      minAmount: 100_000,
    });

    expect(qb.getCount).not.toHaveBeenCalled();
    expect(result.total).toBe(2);
  });
});

describe("ClientsService — list count consistency", () => {
  let qb: ReturnType<typeof createMockQueryBuilder>;

  beforeEach(() => {
    qb = createMockQueryBuilder();
    vi.mocked(AppDataSource.getRepository).mockReturnValue({
      createQueryBuilder: vi.fn().mockReturnValue(qb),
    } as unknown as ReturnType<typeof AppDataSource.getRepository>);
    vi.clearAllMocks();
  });

  test("ADMIN count equals the number of clients with Creances", async () => {
    qb.getRawMany
      .mockResolvedValueOnce([makeRawClientRow(), makeRawClientRow()])
      .mockResolvedValueOnce([{ id: "1" }, { id: "2" }]);

    const result = await ClientsService.list(adminUser, { page: 1, limit: 20 });

    expect(result.items).toHaveLength(2);
    expect(result.total).toBe(2);
  });

  test("ADMIN does not count clients that have no Creances", async () => {
    qb.getRawMany.mockResolvedValue([]);

    const result = await ClientsService.list(adminUser, { page: 1, limit: 20 });

    expect(result.items).toHaveLength(0);
    expect(result.total).toBe(0);
  });

  test("USER count is scoped to assigned créances", async () => {
    qb.getRawMany
      .mockResolvedValueOnce([makeRawClientRow()])
      .mockResolvedValueOnce([{ id: "1" }]);

    const result = await ClientsService.list(regularUser, { page: 1, limit: 20 });

    expect(result.items).toHaveLength(1);
    expect(result.total).toBe(1);
    expect(qb.getCount).not.toHaveBeenCalled();
  });

  test("search filter count matches the returned rows", async () => {
    qb.getRawMany
      .mockResolvedValueOnce([makeRawClientRow()])
      .mockResolvedValueOnce([{ id: "1" }]);

    const result = await ClientsService.list(adminUser, {
      page: 1,
      limit: 20,
      search: "Techno",
    });

    expect(result.items).toHaveLength(1);
    expect(result.total).toBe(1);
  });

  test("minAmount filter count matches the returned rows", async () => {
    qb.getRawMany
      .mockResolvedValueOnce([makeRawClientRow()])
      .mockResolvedValueOnce([{ id: "1" }]);

    const result = await ClientsService.list(adminUser, {
      page: 1,
      limit: 20,
      minAmount: 100_000,
    });

    expect(result.items).toHaveLength(1);
    expect(result.total).toBe(1);
  });

  test("wilaya filter count matches the returned rows", async () => {
    qb.getRawMany
      .mockResolvedValueOnce([makeRawClientRow()])
      .mockResolvedValueOnce([{ id: "1" }]);

    const result = await ClientsService.list(adminUser, {
      page: 1,
      limit: 20,
      wilaya: "Alger",
    });

    expect(result.items).toHaveLength(1);
    expect(result.total).toBe(1);
  });

  test("type filter count matches the returned rows", async () => {
    qb.getRawMany
      .mockResolvedValueOnce([makeRawClientRow()])
      .mockResolvedValueOnce([{ id: "1" }]);

    const result = await ClientsService.list(adminUser, {
      page: 1,
      limit: 20,
      type: "ORGANIZATION",
    });

    expect(result.items).toHaveLength(1);
    expect(result.total).toBe(1);
  });

  test("combined filters count matches the returned rows", async () => {
    qb.getRawMany
      .mockResolvedValueOnce([makeRawClientRow()])
      .mockResolvedValueOnce([{ id: "1" }]);

    const result = await ClientsService.list(adminUser, {
      page: 1,
      limit: 20,
      search: "Techno",
      wilaya: "Alger",
      type: "ORGANIZATION",
      minAmount: 100_000,
    });

    expect(result.items).toHaveLength(1);
    expect(result.total).toBe(1);
  });

  test("count stays consistent across pages of the same matching dataset", async () => {
    qb.getRawMany.mockResolvedValue([makeRawClientRow(), makeRawClientRow()]);

    const page1 = await ClientsService.list(adminUser, { page: 1, limit: 1 });
    const page2 = await ClientsService.list(adminUser, { page: 2, limit: 1 });

    expect(page1.total).toBe(2);
    expect(page2.total).toBe(2);
    expect(page1.page).toBe(1);
    expect(page2.page).toBe(2);
  });

  test("count is correct for a partial last page", async () => {
    qb.getRawMany.mockResolvedValue([
      makeRawClientRow(),
      makeRawClientRow(),
      makeRawClientRow(),
    ]);

    const result = await ClientsService.list(adminUser, { page: 2, limit: 2 });

    expect(result.total).toBe(3);
    expect(result.page).toBe(2);
  });
});
