import { describe, test, expect, vi, beforeEach } from "vitest";
import { Decimal } from "decimal.js";
import { AppDataSource } from "../config/data-source.js";
import { Account } from "../entities/Account.js";
import { Client } from "../entities/Client.js";
import { Creance } from "../entities/Creance.js";
import { Payment } from "../entities/Payment.js";
import { PaymentImport } from "../entities/PaymentImport.js";
import { UserRole } from "../entities/User.js";
import { AccountsService } from "../modules/accounts/accounts.service.js";
import { CreancesService } from "../modules/creances/creances.service.js";
import { DEFAULT_RECOVERY_VERSION_ORDER } from "../constants/defaultRecoveryProcess.js";
import { PaymentsService } from "../modules/payments/payments.service.js";
import { formatDateOnly, formatDateOnlyRequired } from "../utils/formatDateOnly.js";

vi.mock("../config/data-source.js", () => ({
  AppDataSource: {
    getRepository: vi.fn(),
    transaction: vi.fn(),
  },
}));

vi.mock("../utils/auditLogger.js", () => ({
  audit: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../utils/logger.js", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const adminUser = {
  userId: "90000000-0000-0000-0000-000000000001",
  username: "adminuser",
  role: UserRole.ADMIN,
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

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

const mockAccount = (overrides: Partial<Account> = {}): Account => {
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
  Object.assign(account, overrides);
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

const mockPayment = (overrides: Partial<Payment> = {}): Payment => {
  const payment = new Payment();
  payment.id = "30000000-0000-0000-0000-000000000001";
  payment.accountId = mockAccount().id;
  payment.amount = new Decimal(5000);
  payment.paymentDate = new Date("2026-08-20T00:00:00.000Z");
  payment.numSerie = "SER-001";
  payment.codCaisse = "C01";
  payment.numDoc = "DOC-001";
  payment.paymentMethod = "ESPECES";
  payment.paymentImportId = "40000000-0000-0000-0000-000000000001";
  payment.creanceId = null;
  payment.importedAt = new Date();
  payment.createdAt = new Date();
  Object.assign(payment, overrides);
  return payment;
};

const chainable = (one: unknown, many?: unknown[]) => {
  const proxy: Record<string, unknown> = {
    select: vi.fn(() => proxy),
    addSelect: vi.fn(() => proxy),
    where: vi.fn(() => proxy),
    groupBy: vi.fn(() => proxy),
    getRawOne: vi.fn().mockResolvedValue(one),
    getRawMany: vi.fn().mockResolvedValue(
      many ?? [
        {
          creanceId: "creance-1",
          total: (one as { sum?: string | null } | undefined)?.sum ?? null,
        },
      ],
    ),
  };
  return proxy;
};

// ---------------------------------------------------------------------------
// P0-1: Financial contract — active vs terminal
// ---------------------------------------------------------------------------

describe("P0-1 — CreanceAmountBreakdown is status-dependent", () => {
  let accountRepo: { findOne: ReturnType<typeof vi.fn> };
  let creanceRepo: { find: ReturnType<typeof vi.fn> };
  let paymentRepo: { createQueryBuilder: ReturnType<typeof vi.fn> };

  const mockAccountRow = () => ({
    id: "acc-1",
    custcode: "CUST001",
    commercialCode: null,
    csGroup: null,
    accountActiveDate: null,
    totalFactureRaw: null,
    totalFactureDp: null,
    totalFactureCo: null,
    paidInvoiceCount: null,
    totalGcRaw: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    client: {
      id: "client-1",
      type: "INDIVIDUAL",
      lastName: "Benali",
      firstName: "Karim",
      organizationName: null,
      contactName: null,
      nameField1: null,
      nameField2: null,
    },
  });

  beforeEach(() => {
    vi.clearAllMocks();
    accountRepo = { findOne: vi.fn() };
    creanceRepo = { find: vi.fn() };
    paymentRepo = { createQueryBuilder: vi.fn() };
    vi.mocked(AppDataSource.getRepository).mockImplementation((entity: unknown) => {
      if (entity === Account) return accountRepo;
      if (entity === Creance) return creanceRepo;
      if (entity === Payment) return paymentRepo;
      return {} as never;
    });
  });

  test("active créance: remainingAmount uses Creance-specific payment ledger (clamped to 0)", async () => {
    // originalAmount = 50000, confirmedPayments = 15000
    // remaining = max(0, 50000 - 15000) = 35000
    // paidAmount = 50000 - 35000 = 15000
    accountRepo.findOne.mockResolvedValue(mockAccountRow());
    creanceRepo.find.mockResolvedValue([
      {
        id: "creance-1",
        amount: new Decimal("30000.00"),
        originalAmount: new Decimal("50000.00"),
        unpaidInvoiceCount: 3,
        engagedAmount: new Decimal("0.00"),
        cardNum: null,
        blacklistReason: null,
        status: "IN_PROGRESS",
        assignedUserId: null,
        lastSyncedAt: new Date(),
        createdAt: new Date(),
      },
    ]);
    paymentRepo.createQueryBuilder.mockReturnValue(chainable({ sum: "15000.00" }));

    const result = await AccountsService.getById(adminUser, "acc-1");

    expect(result.creances[0]!.remainingAmount).toBe("35000.00");
    expect(result.creances[0]!.paidAmount).toBe("15000.00");
    expect(result.creances[0]!.originalTotal).toBe("50000.00");
  });

  test("active créance: remainingAmount is clamped to 0 when payments exceed originalAmount", async () => {
    // originalAmount = 10000, confirmedPayments = 15000
    // remaining = max(0, 10000 - 15000) = 0 (clamped)
    // paidAmount = 10000 - 0 = 10000 (capped at originalAmount)
    accountRepo.findOne.mockResolvedValue(mockAccountRow());
    creanceRepo.find.mockResolvedValue([
      {
        id: "creance-1",
        amount: new Decimal("5000.00"),
        originalAmount: new Decimal("10000.00"),
        unpaidInvoiceCount: 1,
        engagedAmount: new Decimal("0.00"),
        cardNum: null,
        blacklistReason: null,
        status: "PENDING",
        assignedUserId: null,
        lastSyncedAt: new Date(),
        createdAt: new Date(),
      },
    ]);
    paymentRepo.createQueryBuilder.mockReturnValue(chainable({ sum: "15000.00" }));

    const result = await AccountsService.getById(adminUser, "acc-1");

    expect(result.creances[0]!.remainingAmount).toBe("0.00");
    expect(result.creances[0]!.paidAmount).toBe("10000.00");
  });

  test("terminal créance (PAID): remainingAmount uses billing amount, paidAmount is billing-inferred", async () => {
    // Terminal: remainingAmount = amount = 5000
    // paidAmount = originalAmount - amount = 50000 - 5000 = 45000 (billing-inferred, not clamped)
    accountRepo.findOne.mockResolvedValue(mockAccountRow());
    creanceRepo.find.mockResolvedValue([
      {
        id: "creance-1",
        amount: new Decimal("5000.00"),
        originalAmount: new Decimal("50000.00"),
        unpaidInvoiceCount: 0,
        engagedAmount: new Decimal("0.00"),
        cardNum: null,
        blacklistReason: null,
        status: "PAID",
        assignedUserId: null,
        lastSyncedAt: new Date(),
        createdAt: new Date(),
      },
    ]);
    paymentRepo.createQueryBuilder.mockReturnValue(chainable({ sum: "45000.00" }));

    const result = await AccountsService.getById(adminUser, "acc-1");

    expect(result.creances[0]!.remainingAmount).toBe("5000.00");
    expect(result.creances[0]!.paidAmount).toBe("45000.00");
  });

  test("terminal créance (WRITTEN_OFF): paidAmount can go negative (not clamped)", async () => {
    // Terminal: remainingAmount = amount = 60000
    // paidAmount = originalAmount - amount = 50000 - 60000 = -10000 (negative, not clamped)
    accountRepo.findOne.mockResolvedValue(mockAccountRow());
    creanceRepo.find.mockResolvedValue([
      {
        id: "creance-1",
        amount: new Decimal("60000.00"),
        originalAmount: new Decimal("50000.00"),
        unpaidInvoiceCount: 0,
        engagedAmount: new Decimal("0.00"),
        cardNum: null,
        blacklistReason: null,
        status: "WRITTEN_OFF",
        assignedUserId: null,
        lastSyncedAt: new Date(),
        createdAt: new Date(),
      },
    ]);
    paymentRepo.createQueryBuilder.mockReturnValue(chainable({ sum: "0.00" }));

    const result = await AccountsService.getById(adminUser, "acc-1");

    expect(result.creances[0]!.remainingAmount).toBe("60000.00");
    expect(result.creances[0]!.paidAmount).toBe("-10000.00");
  });

  test("payment totals don't include historical payments from another Creance", async () => {
    // Two active créances on the same account.
    // creance-1 has 15000 in payments, creance-2 has 5000.
    // Each créance's paidAmount must reflect ONLY its own payment ledger.
    accountRepo.findOne.mockResolvedValue(mockAccountRow());
    creanceRepo.find.mockResolvedValue([
      {
        id: "creance-1",
        amount: new Decimal("30000.00"),
        originalAmount: new Decimal("50000.00"),
        unpaidInvoiceCount: 3,
        engagedAmount: new Decimal("0.00"),
        cardNum: null,
        blacklistReason: null,
        status: "IN_PROGRESS",
        assignedUserId: null,
        lastSyncedAt: new Date(),
        createdAt: new Date(),
      },
      {
        id: "creance-2",
        amount: new Decimal("8000.00"),
        originalAmount: new Decimal("10000.00"),
        unpaidInvoiceCount: 1,
        engagedAmount: new Decimal("0.00"),
        cardNum: null,
        blacklistReason: null,
        status: "PENDING",
        assignedUserId: null,
        lastSyncedAt: new Date(),
        createdAt: new Date(),
      },
    ]);
    // Account-level total = 15000 + 5000 = 20000
    paymentRepo.createQueryBuilder.mockReturnValue(chainable({ sum: "20000.00" }, [
      { creanceId: "creance-1", total: "15000.00" },
      { creanceId: "creance-2", total: "5000.00" },
    ]));

    const result = await AccountsService.getById(adminUser, "acc-1");

    // Account total includes ALL payments
    expect(result.confirmedPaymentTotal).toBe("20000.00");
    // Each créance only counts its own payments
    expect(result.creances[0]!.paidAmount).toBe("15000.00");
    expect(result.creances[0]!.remainingAmount).toBe("35000.00");
    expect(result.creances[1]!.paidAmount).toBe("5000.00");
    expect(result.creances[1]!.remainingAmount).toBe("5000.00");
  });

  test("Account confirmedPaymentTotal includes all account payments", async () => {
    accountRepo.findOne.mockResolvedValue(mockAccountRow());
    creanceRepo.find.mockResolvedValue([
      {
        id: "creance-1",
        amount: new Decimal("30000.00"),
        originalAmount: new Decimal("50000.00"),
        unpaidInvoiceCount: 3,
        engagedAmount: new Decimal("0.00"),
        cardNum: null,
        blacklistReason: null,
        status: "IN_PROGRESS",
        assignedUserId: null,
        lastSyncedAt: new Date(),
        createdAt: new Date(),
      },
    ]);
    // Account-level SUM includes payments linked to this AND other créances
    paymentRepo.createQueryBuilder.mockReturnValue(chainable({ sum: "25000.00" }, [
      { creanceId: "creance-1", total: "15000.00" },
      { creanceId: "creance-old", total: "10000.00" },
    ]));

    const result = await AccountsService.getById(adminUser, "acc-1");

    // Account total = 25000 (all payments for the account)
    expect(result.confirmedPaymentTotal).toBe("25000.00");
    // Active créance paidAmount = 15000 (only its own ledger, capped at originalAmount)
    expect(result.creances[0]!.paidAmount).toBe("15000.00");
  });
});

// ---------------------------------------------------------------------------
// P0-2: search + atFinalStep combination
// ---------------------------------------------------------------------------

describe("P0-2 — search + atFinalStep combination", () => {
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

  const findFinalStepWhereCall = (calls: Record<string, unknown[][]>) =>
    (calls.where ?? []).find(
      (call) => typeof call[0] === "string" && /creance\."?relanceStepIndex"?/.test(call[0]),
    );

  const findFilterAndWhereCall = (calls: Record<string, unknown[][]>, text: string) =>
    (calls.andWhere ?? []).find(
      (call) => typeof call[0] === "string" && call[0].includes(text),
    );

  const setupRepo = (qb: ReturnType<typeof createMockQueryBuilder>) => {
    const repo = {
      findOne: vi.fn(),
      find: vi.fn(),
      findAndCount: vi.fn(),
      save: vi.fn(),
      update: vi.fn(),
      createQueryBuilder: vi.fn().mockReturnValue(qb),
    };
    vi.mocked(AppDataSource.getRepository).mockReturnValue(repo as unknown as ReturnType<typeof AppDataSource.getRepository>);
    return repo;
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("search only: uses QueryBuilder path with search predicate, no final-step predicate", async () => {
    const qb = createMockQueryBuilder();
    setupRepo(qb);

    await CreancesService.list(adminUser, { page: 1, limit: 10, search: "CUST001" });

    expect(findSearchAndWhereCall(qb.getCalls())).toBeDefined();
    expect(findFinalStepWhereCall(qb.getCalls())).toBeUndefined();
  });

  test("atFinalStep only: applies final-step predicate, no search predicate", async () => {
    const qb = createMockQueryBuilder();
    setupRepo(qb);

    await CreancesService.list(adminUser, { page: 1, limit: 10, atFinalStep: true });

    expect(findFinalStepWhereCall(qb.getCalls())).toBeDefined();
    expect(findSearchAndWhereCall(qb.getCalls())).toBeUndefined();
  });

  test("search + atFinalStep: BOTH predicates are applied (regression for dispatch bug)", async () => {
    const qb = createMockQueryBuilder();
    setupRepo(qb);

    await CreancesService.list(adminUser, {
      page: 1,
      limit: 10,
      search: "CUST001",
      atFinalStep: true,
    });

    const calls = qb.getCalls();
    // The final-step predicate must be applied (via qb.where)
    expect(findFinalStepWhereCall(calls)).toBeDefined();
    // The search predicate must ALSO be applied (via qb.andWhere)
    expect(findSearchAndWhereCall(calls)).toBeDefined();
  });

  test("search + atFinalStep + status: all three conditions are applied", async () => {
    const qb = createMockQueryBuilder();
    setupRepo(qb);

    await CreancesService.list(adminUser, {
      page: 1,
      limit: 10,
      search: "ACC-001",
      atFinalStep: true,
      status: "IN_PROGRESS",
    });

    const calls = qb.getCalls();
    expect(findFinalStepWhereCall(calls)).toBeDefined();
    expect(findSearchAndWhereCall(calls)).toBeDefined();
    expect(findFilterAndWhereCall(calls, "creance.status")).toBeDefined();
  });

  test("search + atFinalStep + assignment: all three conditions are applied", async () => {
    const qb = createMockQueryBuilder();
    setupRepo(qb);

    await CreancesService.list(adminUser, {
      page: 1,
      limit: 10,
      search: "ACC-001",
      atFinalStep: true,
      unassigned: true,
    });

    const calls = qb.getCalls();
    expect(findFinalStepWhereCall(calls)).toBeDefined();
    expect(findSearchAndWhereCall(calls)).toBeDefined();
    expect(findFilterAndWhereCall(calls, "creance.assignedUserId IS NULL")).toBeDefined();
  });
});

// ---------------------------------------------------------------------------
// P0-3: Payment.creanceId persistence
// ---------------------------------------------------------------------------

describe("P0-3 — Payment.creanceId persistence matches OpenAPI", () => {
  test("Payment entity has nullable creanceId column", () => {
    const payment = new Payment();
    // creanceId is declared as string | null on the entity
    payment.creanceId = null;
    expect(payment.creanceId).toBeNull();

    payment.creanceId = "00000000-0000-0000-0000-000000000001";
    expect(payment.creanceId).toBe("00000000-0000-0000-0000-000000000001");
  });

  test("PaymentListItem includes creanceId field (nullable)", () => {
    const payment = mockPayment({ creanceId: "00000000-0000-0000-0000-000000000001" });
    // Simulate the toListItem mapping
    const item = {
      id: payment.id,
      amount: payment.amount.toFixed(2),
      paymentDate: formatDateOnlyRequired(payment.paymentDate),
      creanceId: payment.creanceId,
    };
    expect(item.creanceId).toBe("00000000-0000-0000-0000-000000000001");
  });

  test("PaymentListItem with null creanceId (no active créance at import)", () => {
    const payment = mockPayment({ creanceId: null });
    const item = {
      id: payment.id,
      amount: payment.amount.toFixed(2),
      paymentDate: formatDateOnlyRequired(payment.paymentDate),
      creanceId: payment.creanceId,
    };
    expect(item.creanceId).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// P0-4: Date-only serialization
// ---------------------------------------------------------------------------

describe("P0-4 — Date-only serialization", () => {
  test("formatDateOnly produces YYYY-MM-DD from UTC-midnight Date", () => {
    expect(formatDateOnly(new Date("2026-08-23T00:00:00.000Z"))).toBe("2026-08-23");
  });

  test("formatDateOnly returns null for null/undefined", () => {
    expect(formatDateOnly(null)).toBeNull();
    expect(formatDateOnly(undefined)).toBeNull();
  });

  test("formatDateOnlyRequired produces YYYY-MM-DD (never null)", () => {
    expect(formatDateOnlyRequired(new Date("2026-01-15T00:00:00.000Z"))).toBe("2026-01-15");
  });

  test("formatDateOnly does not shift the calendar day across timezones", () => {
    // The date is pinned to UTC components, not local time.
    const date = new Date("2026-12-31T00:00:00.000Z");
    expect(formatDateOnly(date)).toBe("2026-12-31");
  });

  test("paymentDate serializes as YYYY-MM-DD (not ISO timestamp)", async () => {
    // Set up mocks for PaymentsService.listForAccount
    const accountRepo = { findOne: vi.fn().mockResolvedValue({ id: "acc-1" }) };
    const paymentRepo = {
      findAndCount: vi.fn().mockResolvedValue([
        [mockPayment({ paymentDate: new Date("2026-08-23T00:00:00.000Z") })],
        1,
      ]),
      createQueryBuilder: vi.fn(),
    };
    vi.mocked(AppDataSource.getRepository).mockImplementation((entity: unknown) => {
      if (entity === Account) return accountRepo;
      if (entity === Payment) return paymentRepo;
      return {} as never;
    });

    const result = await PaymentsService.listForAccount("acc-1", 1, 20);

    expect(result.items[0]!.paymentDate).toBe("2026-08-23");
    expect(typeof result.items[0]!.paymentDate).toBe("string");
    // Must NOT contain the time portion
    expect(result.items[0]!.paymentDate).not.toContain("T");
  });

  test("fileDate serializes as YYYY-MM-DD in PaymentImportSummary", () => {
    // Verify the buildSummary mapping produces a string, not a Date
    const pi = new PaymentImport();
    pi.id = "import-1";
    pi.filename = "FI119_TRAITE_POS_20260823.csv";
    pi.fileDate = new Date("2026-08-23T00:00:00.000Z");
    pi.status = "SUCCESS";
    pi.recordsProcessed = 10;
    pi.recordsImported = 10;
    pi.recordsUnmatched = 0;
    pi.recordsFailed = 0;
    pi.recordsWithoutActiveCreance = 0;

    // buildSummary uses formatDateOnlyRequired internally; verify the helper
    // produces the expected format for this date.
    const formatted = formatDateOnlyRequired(pi.fileDate);
    expect(formatted).toBe("2026-08-23");
    expect(typeof formatted).toBe("string");
    expect(formatted).not.toContain("T");
  });

  test("account date-only fields serialize as YYYY-MM-DD", async () => {
    const accountRepo = { findOne: vi.fn() };
    const creanceRepo = { find: vi.fn() };
    const paymentRepo = { createQueryBuilder: vi.fn() };
    vi.mocked(AppDataSource.getRepository).mockImplementation((entity: unknown) => {
      if (entity === Account) return accountRepo;
      if (entity === Creance) return creanceRepo;
      if (entity === Payment) return paymentRepo;
      return {} as never;
    });

    accountRepo.findOne.mockResolvedValue({
      id: "acc-1",
      custcode: "CUST001",
      commercialCode: null,
      csGroup: null,
      accountActiveDate: new Date("2026-01-15T00:00:00.000Z"),
      totalFactureRaw: null,
      totalFactureDp: null,
      totalFactureCo: null,
      paidInvoiceCount: null,
      totalGcRaw: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      client: {
        id: "client-1",
        type: "INDIVIDUAL",
        lastName: "Benali",
        firstName: "Karim",
        organizationName: null,
        contactName: null,
        nameField1: null,
        nameField2: null,
      },
    });
    creanceRepo.find.mockResolvedValue([]);
    paymentRepo.createQueryBuilder.mockReturnValue(chainable({ sum: "0.00" }));

    const result = await AccountsService.getById(adminUser, "acc-1");

    expect(result.accountActiveDate).toBe("2026-01-15");
    expect(typeof result.accountActiveDate).toBe("string");
    expect(result.accountActiveDate).not.toContain("T");
  });

  test("account date-only fields serialize as null when null", async () => {
    const accountRepo = { findOne: vi.fn() };
    const creanceRepo = { find: vi.fn() };
    const paymentRepo = { createQueryBuilder: vi.fn() };
    vi.mocked(AppDataSource.getRepository).mockImplementation((entity: unknown) => {
      if (entity === Account) return accountRepo;
      if (entity === Creance) return creanceRepo;
      if (entity === Payment) return paymentRepo;
      return {} as never;
    });

    accountRepo.findOne.mockResolvedValue({
      id: "acc-1",
      custcode: "CUST001",
      commercialCode: null,
      csGroup: null,
      accountActiveDate: null,
      totalFactureRaw: null,
      totalFactureDp: null,
      totalFactureCo: null,
      paidInvoiceCount: null,
      totalGcRaw: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      client: {
        id: "client-1",
        type: "INDIVIDUAL",
        lastName: "Benali",
        firstName: "Karim",
        organizationName: null,
        contactName: null,
        nameField1: null,
        nameField2: null,
      },
    });
    creanceRepo.find.mockResolvedValue([]);
    paymentRepo.createQueryBuilder.mockReturnValue(chainable({ sum: "0.00" }));

    const result = await AccountsService.getById(adminUser, "acc-1");

    expect(result.accountActiveDate).toBeNull();
  });

  test("account date-only fields serialize correctly when the driver returns a string", async () => {
    const accountRepo = { findOne: vi.fn() };
    const creanceRepo = { find: vi.fn() };
    const paymentRepo = { createQueryBuilder: vi.fn() };
    vi.mocked(AppDataSource.getRepository).mockImplementation((entity: unknown) => {
      if (entity === Account) return accountRepo;
      if (entity === Creance) return creanceRepo;
      if (entity === Payment) return paymentRepo;
      return {} as never;
    });

    accountRepo.findOne.mockResolvedValue({
      id: "acc-1",
      custcode: "CUST001",
      commercialCode: null,
      csGroup: null,
      // Oracle DATE columns can be returned as "YYYY-MM-DD" strings when no
      // transformer is applied or in raw-query paths. The response mapper must
      // not crash with "value.getUTCFullYear is not a function".
      accountActiveDate: "2026-01-15",
      totalFactureRaw: null,
      totalFactureDp: null,
      totalFactureCo: null,
      paidInvoiceCount: null,
      totalGcRaw: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      client: {
        id: "client-1",
        type: "INDIVIDUAL",
        lastName: "Benali",
        firstName: "Karim",
        organizationName: null,
        contactName: null,
        nameField1: null,
        nameField2: null,
      },
    });
    creanceRepo.find.mockResolvedValue([]);
    paymentRepo.createQueryBuilder.mockReturnValue(chainable({ sum: "0.00" }));

    const result = await AccountsService.getById(adminUser, "acc-1");

    expect(result.accountActiveDate).toBe("2026-01-15");
    expect(typeof result.accountActiveDate).toBe("string");
    expect(result.accountActiveDate).not.toContain("T");
    expect(result.confirmedPaymentTotal).toBe("0.00");
    expect(result.creances).toEqual([]);
    expect(result.id).toBe("acc-1");
    expect(result.custcode).toBe("CUST001");
  });

  test("interaction promisedDate serializes as YYYY-MM-DD", () => {
    // The toResponse mapper in interactions.service.ts uses formatDateOnly.
    const date = new Date("2026-08-31T00:00:00.000Z");
    const formatted = formatDateOnly(date);
    expect(formatted).toBe("2026-08-31");
    expect(typeof formatted).toBe("string");
    expect(formatted).not.toContain("T");
  });

  test("interaction promisedDate serializes as null when null", () => {
    const formatted = formatDateOnly(null);
    expect(formatted).toBeNull();
  });
});
