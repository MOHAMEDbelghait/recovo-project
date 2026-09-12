import { describe, test, expect, vi, beforeEach } from "vitest";
import { Decimal } from "decimal.js";
import { AppError } from "../utils/AppError.js";
import { AppDataSource } from "../config/data-source.js";
import { Account } from "../entities/Account.js";
import { Creance } from "../entities/Creance.js";
import { Payment } from "../entities/Payment.js";
import { PaymentImport } from "../entities/PaymentImport.js";
import { PaymentImportService } from "../modules/payment-import/payment-import.service.js";
import { AUDIT_ACTIONS } from "../constants/auditActions.js";
import { audit } from "../utils/auditLogger.js";
import { logger } from "../utils/logger.js";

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
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

// The import service calls CreancesService.findActiveCreanceForAccount for
// context only (to count rows without an active recovery case). It never
// mutates the returned Creance. Mocked here so the test never hits a real DB.
// vi.hoisted ensures the mock fn exists before the hoisted vi.mock factory runs.
const { findActiveCreanceForAccount } = vi.hoisted(() => ({
  findActiveCreanceForAccount: vi.fn(),
}));
vi.mock("../modules/creances/creances.service.js", () => ({
  CreancesService: { findActiveCreanceForAccount },
}));

const actor = {
  userId: "90000000-0000-0000-0000-000000000001",
  username: "admin",
  ipAddress: "127.0.0.1",
  userAgent: "test",
};

const filename = "FI119_TRAITE_POS_20260823.csv";

const mockCsv = (dataRows: string[]): string => {
  const header = [
    "grand_compte",
    "NOM_COMPTE",
    "msisdn_client",
    "num_serie",
    "date_payment",
    "wos",
    "cod_caisse",
    "num_doc",
    "libelle",
    "mnt_timbre",
    "Produit",
    "Situation",
    "montant_payer",
  ].join(",");
  return [header, ...dataRows].join("\n");
};

const validRow = (overrides: Partial<Record<string, string>> = {}): string =>
  [
    overrides.grand_compte ?? "CUST001",
    overrides.NOM_COMPTE ?? "BENALI KARIM",
    overrides.msisdn_client ?? "213555123456",
    overrides.num_serie ?? "SER-001",
    overrides.date_payment ?? "23/08/2026",
    overrides.wos ?? "0",
    overrides.cod_caisse ?? "C01",
    overrides.num_doc ?? "00742",
    overrides.libelle ?? "ESPECES",
    overrides.mnt_timbre ?? "",
    overrides.Produit ?? "",
    overrides.Situation ?? "",
    overrides.montant_payer ?? "1500.00",
  ].join(",");

const mockAccount = (overrides: Partial<Account> = {}): Account => {
  const account = new Account();
  account.id = "10000000-0000-0000-0000-000000000001";
  account.custcode = "CUST001";
  account.clientId = "20000000-0000-0000-0000-000000000001";
  account.createdAt = new Date();
  account.updatedAt = new Date();
  Object.assign(account, overrides);
  return account;
};

const mockPaymentImport = (overrides: Partial<PaymentImport> = {}): PaymentImport => {
  const pi = new PaymentImport();
  pi.id = "40000000-0000-0000-0000-000000000001";
  pi.filename = filename;
  pi.fileDate = new Date("2026-08-23T00:00:00.000Z");
  pi.recordsProcessed = 0;
  pi.recordsImported = 0;
  pi.recordsUnmatched = 0;
  pi.recordsFailed = 0;
  pi.status = "PARTIAL";
  pi.errorMessage = null;
  pi.createdAt = new Date();
  pi.updatedAt = new Date();
  Object.assign(pi, overrides);
  return pi;
};

const createMockRepo = () => ({
  findOne: vi.fn(),
  find: vi.fn(),
  findAndCount: vi.fn(),
  create: vi.fn(),
  save: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
  createQueryBuilder: vi.fn(),
});

describe("PaymentImportService.importPaymentFile", () => {
  let paymentImportRepo: ReturnType<typeof createMockRepo>;
  let accountRepo: ReturnType<typeof createMockRepo>;
  let paymentRepo: ReturnType<typeof createMockRepo>;
  let mockManager: { getRepository: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    vi.clearAllMocks();

    // By default, every matched account has an active Creance (so
    // recordsWithoutActiveCreance stays 0 unless a test overrides this).
    findActiveCreanceForAccount.mockResolvedValue({ id: "creance-active", status: "IN_PROGRESS" });

    paymentImportRepo = createMockRepo();
    accountRepo = createMockRepo();
    paymentRepo = createMockRepo();

    // Pre-check (outside transaction) returns null by default.
    paymentImportRepo.findOne.mockResolvedValue(null);

    // Transaction repos — create and save must add an id to PaymentImport.
    paymentImportRepo.create.mockImplementation((data: unknown) => ({ ...data as object }));
    paymentImportRepo.save.mockImplementation(async (entity: unknown) => {
      const e = entity as Record<string, unknown>;
      if (!e.id) e.id = "40000000-0000-0000-0000-000000000001";
      return { ...e };
    });

    paymentRepo.create.mockImplementation((data: unknown) => ({ ...data as object }));
    paymentRepo.save.mockImplementation(async (entity: unknown) => {
      const e = entity as Record<string, unknown>;
      if (!e.id) e.id = "30000000-0000-0000-0000-000000000001";
      return { ...e };
    });

    const getRepo = (entity: unknown) => {
      if (entity === PaymentImport) return paymentImportRepo;
      if (entity === Account) return accountRepo;
      if (entity === Payment) return paymentRepo;
      return createMockRepo();
    };

    vi.mocked(AppDataSource.getRepository).mockImplementation(getRepo);

    mockManager = { getRepository: vi.fn().mockImplementation(getRepo) };
    vi.mocked(AppDataSource.transaction).mockImplementation(async (callback) =>
      callback(mockManager as unknown as Parameters<typeof AppDataSource.transaction>[0] extends (mgr: infer M) => unknown ? M : never),
    );
  });

  test("valid payment file imports successfully", async () => {
    const csv = mockCsv([validRow()]);
    accountRepo.findOne.mockResolvedValue(mockAccount());

    const result = await PaymentImportService.importPaymentFile(
      Buffer.from(csv),
      filename,
      actor,
    );

    expect(result.filename).toBe(filename);
    expect(result.status).toBe("SUCCESS");
    expect(result.recordsProcessed).toBe(1);
    expect(result.recordsImported).toBe(1);
    expect(result.recordsUnmatched).toBe(0);
    expect(result.recordsFailed).toBe(0);
    expect(paymentRepo.save).toHaveBeenCalledTimes(1);
  });

  test("filename date is stored correctly on PaymentImport", async () => {
    const csv = mockCsv([validRow()]);
    accountRepo.findOne.mockResolvedValue(mockAccount());

    await PaymentImportService.importPaymentFile(Buffer.from(csv), filename, actor);

    const createCall = paymentImportRepo.create.mock.calls[0]![0] as Record<string, unknown>;
    expect(createCall.fileDate).toBeInstanceOf(Date);
    expect((createCall.fileDate as Date).toISOString()).toBe("2026-08-23T00:00:00.000Z");
  });

  test("every valid CSV row creates one Payment", async () => {
    const csv = mockCsv([
      validRow({ num_doc: "001", montant_payer: "1000.00" }),
      validRow({ num_doc: "002", montant_payer: "2000.00" }),
      validRow({ num_doc: "003", montant_payer: "3000.00" }),
    ]);
    accountRepo.findOne.mockResolvedValue(mockAccount());

    const result = await PaymentImportService.importPaymentFile(
      Buffer.from(csv),
      filename,
      actor,
    );

    expect(result.recordsImported).toBe(3);
    expect(paymentRepo.save).toHaveBeenCalledTimes(3);
  });

  test("multiple rows with the same grand_compte create multiple Payments", async () => {
    const csv = mockCsv([
      validRow({ montant_payer: "1000.00" }),
      validRow({ montant_payer: "2000.00" }),
      validRow({ montant_payer: "3000.00" }),
    ]);
    accountRepo.findOne.mockResolvedValue(mockAccount());

    const result = await PaymentImportService.importPaymentFile(
      Buffer.from(csv),
      filename,
      actor,
    );

    expect(result.recordsImported).toBe(3);
    expect(paymentRepo.save).toHaveBeenCalledTimes(3);
    // All three payments use the same accountId
    const savedPayments = paymentRepo.save.mock.calls.map(
      (call) => (call[0] as { accountId: string }).accountId,
    );
    expect(new Set(savedPayments).size).toBe(1);
    expect(savedPayments[0]).toBe("10000000-0000-0000-0000-000000000001");
  });

  test("grand_compte matches Account.custcode", async () => {
    const csv = mockCsv([validRow({ grand_compte: "CUST999" })]);
    accountRepo.findOne.mockImplementation(async ({ where }: { where: { custcode: string } }) => {
      if (where.custcode === "CUST999") {
        return mockAccount({ id: "ACC-999", custcode: "CUST999" });
      }
      return null;
    });

    await PaymentImportService.importPaymentFile(Buffer.from(csv), filename, actor);

    expect(accountRepo.findOne).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { custcode: "CUST999" },
      }),
    );

    const savedPayment = paymentRepo.save.mock.calls[0]![0] as { accountId: string };
    expect(savedPayment.accountId).toBe("ACC-999");
  });

  test("unknown grand_compte becomes an unmatched row", async () => {
    const csv = mockCsv([validRow({ grand_compte: "UNKNOWN" })]);
    accountRepo.findOne.mockResolvedValue(null);

    const result = await PaymentImportService.importPaymentFile(
      Buffer.from(csv),
      filename,
      actor,
    );

    expect(result.recordsImported).toBe(0);
    expect(result.recordsUnmatched).toBe(1);
    expect(result.status).toBe("FAILED");
    expect(paymentRepo.save).not.toHaveBeenCalled();
  });

  test("unmatched rows do not create Payment records", async () => {
    const csv = mockCsv([
      validRow({ grand_compte: "CUST001", montant_payer: "1000.00" }),
      validRow({ grand_compte: "UNKNOWN", montant_payer: "2000.00" }),
    ]);
    accountRepo.findOne.mockImplementation(async ({ where }: { where: { custcode: string } }) => {
      return where.custcode === "CUST001" ? mockAccount() : null;
    });

    const result = await PaymentImportService.importPaymentFile(
      Buffer.from(csv),
      filename,
      actor,
    );

    expect(result.recordsImported).toBe(1);
    expect(result.recordsUnmatched).toBe(1);
    expect(paymentRepo.save).toHaveBeenCalledTimes(1);
    const saved = paymentRepo.save.mock.calls[0]![0] as { amount: Decimal };
    expect(saved.amount.toFixed(2)).toBe("1000.00");
  });

  test("parser validation errors do not create Payment records", async () => {
    const csv = mockCsv([
      validRow({ grand_compte: "CUST001", montant_payer: "abc" }),
    ]);
    accountRepo.findOne.mockResolvedValue(mockAccount());

    const result = await PaymentImportService.importPaymentFile(
      Buffer.from(csv),
      filename,
      actor,
    );

    expect(result.recordsFailed).toBe(1);
    expect(result.recordsImported).toBe(0);
    expect(paymentRepo.save).not.toHaveBeenCalled();
  });

  test("paymentImportId is set correctly on every Payment", async () => {
    const csv = mockCsv([validRow()]);
    accountRepo.findOne.mockResolvedValue(mockAccount());

    await PaymentImportService.importPaymentFile(Buffer.from(csv), filename, actor);

    const savedPayment = paymentRepo.save.mock.calls[0]![0] as { paymentImportId: string };
    expect(savedPayment.paymentImportId).toBe("40000000-0000-0000-0000-000000000001");
  });

  test("every imported Payment points to the correct Account", async () => {
    const csv = mockCsv([
      validRow({ grand_compte: "CUST001" }),
      validRow({ grand_compte: "CUST002" }),
    ]);
    accountRepo.findOne.mockImplementation(async ({ where }: { where: { custcode: string } }) => {
      if (where.custcode === "CUST001") return mockAccount({ id: "ACC-1", custcode: "CUST001" });
      if (where.custcode === "CUST002") return mockAccount({ id: "ACC-2", custcode: "CUST002" });
      return null;
    });

    await PaymentImportService.importPaymentFile(Buffer.from(csv), filename, actor);

    const saved = paymentRepo.save.mock.calls.map(
      (call) => (call[0] as { accountId: string }).accountId,
    );
    expect(saved).toContain("ACC-1");
    expect(saved).toContain("ACC-2");
  });

  test("PaymentImport counters are correct for a PARTIAL import", async () => {
    const csv = mockCsv([
      validRow({ grand_compte: "CUST001", montant_payer: "1000.00" }),
      validRow({ grand_compte: "UNKNOWN", montant_payer: "2000.00" }),
      validRow({ grand_compte: "CUST001", montant_payer: "abc" }),
    ]);
    accountRepo.findOne.mockImplementation(async ({ where }: { where: { custcode: string } }) => {
      return where.custcode === "CUST001" ? mockAccount() : null;
    });

    const result = await PaymentImportService.importPaymentFile(
      Buffer.from(csv),
      filename,
      actor,
    );

    expect(result.recordsProcessed).toBe(3);
    expect(result.recordsImported).toBe(1);
    expect(result.recordsUnmatched).toBe(1);
    expect(result.recordsFailed).toBe(1);
    expect(result.status).toBe("PARTIAL");
  });

  test("SUCCESS status when all rows import", async () => {
    const csv = mockCsv([
      validRow({ montant_payer: "1000.00" }),
      validRow({ montant_payer: "2000.00" }),
    ]);
    accountRepo.findOne.mockResolvedValue(mockAccount());

    const result = await PaymentImportService.importPaymentFile(
      Buffer.from(csv),
      filename,
      actor,
    );

    expect(result.status).toBe("SUCCESS");
    expect(result.recordsProcessed).toBe(result.recordsImported);
    expect(result.recordsUnmatched).toBe(0);
    expect(result.recordsFailed).toBe(0);
  });

  test("PARTIAL status when some rows are unmatched", async () => {
    const csv = mockCsv([
      validRow({ grand_compte: "CUST001", montant_payer: "1000.00" }),
      validRow({ grand_compte: "UNKNOWN", montant_payer: "2000.00" }),
    ]);
    accountRepo.findOne.mockImplementation(async ({ where }: { where: { custcode: string } }) => {
      return where.custcode === "CUST001" ? mockAccount() : null;
    });

    const result = await PaymentImportService.importPaymentFile(
      Buffer.from(csv),
      filename,
      actor,
    );

    expect(result.status).toBe("PARTIAL");
    expect(result.recordsImported).toBe(1);
    expect(result.recordsUnmatched).toBe(1);
  });

  test("same filename cannot be imported twice", async () => {
    paymentImportRepo.findOne.mockResolvedValue(
      mockPaymentImport({ id: "PI-EXISTING", status: "SUCCESS" }),
    );
    const csv = mockCsv([validRow()]);

    await expect(
      PaymentImportService.importPaymentFile(Buffer.from(csv), filename, actor),
    ).rejects.toThrow(AppError);
    await expect(
      PaymentImportService.importPaymentFile(Buffer.from(csv), filename, actor),
    ).rejects.toThrow("already been imported");

    expect(AppDataSource.transaction).not.toHaveBeenCalled();
  });

  test("empty/no-data file is rejected", async () => {
    const csv = "grand_compte,date_payment,montant_payer";

    await expect(
      PaymentImportService.importPaymentFile(Buffer.from(csv), filename, actor),
    ).rejects.toThrow("no data rows");

    expect(AppDataSource.transaction).not.toHaveBeenCalled();
  });

  test("invalid filename is rejected", async () => {
    const csv = mockCsv([validRow()]);

    await expect(
      PaymentImportService.importPaymentFile(Buffer.from(csv), "bad.csv", actor),
    ).rejects.toThrow("does not match");

    expect(AppDataSource.transaction).not.toHaveBeenCalled();
  });

  test("audit information is recorded on SUCCESS", async () => {
    const csv = mockCsv([validRow()]);
    accountRepo.findOne.mockResolvedValue(mockAccount());

    await PaymentImportService.importPaymentFile(Buffer.from(csv), filename, actor);

    const auditCall = vi.mocked(audit).mock.calls.find(
      (call) => call[0].action === AUDIT_ACTIONS.PAYMENT_IMPORT_COMPLETED,
    );
    expect(auditCall).toBeDefined();
    expect(auditCall![0].userId).toBe(actor.userId);
    expect(auditCall![0].username).toBe(actor.username);
    expect(auditCall![0].entity).toBe("PAYMENT_IMPORT");
    expect(auditCall![0].payload).toMatchObject({
      filename,
      status: "SUCCESS",
      recordsProcessed: 1,
      recordsImported: 1,
    });
  });

  test("audit information is recorded on FAILED", async () => {
    const csv = mockCsv([validRow({ grand_compte: "UNKNOWN" })]);
    accountRepo.findOne.mockResolvedValue(null);

    await PaymentImportService.importPaymentFile(Buffer.from(csv), filename, actor);

    const auditCall = vi.mocked(audit).mock.calls.find(
      (call) => call[0].action === AUDIT_ACTIONS.PAYMENT_IMPORT_FAILED,
    );
    expect(auditCall).toBeDefined();
    expect(auditCall![0].payload).toMatchObject({
      status: "FAILED",
      recordsProcessed: 1,
      recordsImported: 0,
    });
  });

  test("Payment does not modify Creance fields — no Creance repo save/update", async () => {
    const csv = mockCsv([validRow()]);
    accountRepo.findOne.mockResolvedValue(mockAccount());

    await PaymentImportService.importPaymentFile(Buffer.from(csv), filename, actor);

    // The service resolves the active Creance for CONTEXT only (via the
    // mocked CreancesService.findActiveCreanceForAccount). It never calls
    // save/update on a Creance repository — the manager only sees Account,
    // Payment, and PaymentImport repos.
    const getRepoCalls = vi.mocked(mockManager.getRepository).mock.calls;
    const touchedEntities = getRepoCalls.map((call) => {
      const entity = call[0] as { name: string };
      return entity?.name ?? call[0];
    });
    expect(touchedEntities).not.toContain("Creance");
  });

  test("active Creance is resolved for context but never mutated", async () => {
    const csv = mockCsv([validRow({ grand_compte: "CUST001" })]);
    accountRepo.findOne.mockResolvedValue(mockAccount());
    const activeCreance = {
      id: "creance-active-1",
      status: "IN_PROGRESS",
      accountId: "10000000-0000-0000-0000-000000000001",
    };
    findActiveCreanceForAccount.mockResolvedValue(activeCreance);

    await PaymentImportService.importPaymentFile(Buffer.from(csv), filename, actor);

    // findActiveCreanceForAccount was called with the matched account id and
    // the transaction manager (so the read shares the transaction boundary).
    expect(findActiveCreanceForAccount).toHaveBeenCalledWith(
      "10000000-0000-0000-0000-000000000001",
      mockManager,
    );
    // The active Creance id is now persisted on the Payment as creanceId
    // for query-time reconciliation.
    const savedPayment = paymentRepo.save.mock.calls[0]![0] as Record<string, unknown>;
    expect(savedPayment.creanceId).toBe("creance-active-1");
    expect(savedPayment.accountId).toBe("10000000-0000-0000-0000-000000000001");
  });

  test("payment processing does not modify Creance.amount", async () => {
    const csv = mockCsv([validRow({ montant_payer: "20000.00" })]);
    accountRepo.findOne.mockResolvedValue(mockAccount());

    await PaymentImportService.importPaymentFile(Buffer.from(csv), filename, actor);

    // No Creance repository save/update was issued through the manager —
    // Creance.amount cannot have been modified.
    const creanceRepoCalls = vi
      .mocked(mockManager.getRepository)
      .mock.calls.filter((call) => (call[0] as { name: string })?.name === "Creance");
    expect(creanceRepoCalls).toHaveLength(0);
  });

  test("payment processing does not modify Creance.originalAmount", async () => {
    const csv = mockCsv([validRow({ montant_payer: "50000.00" })]);
    accountRepo.findOne.mockResolvedValue(mockAccount());

    await PaymentImportService.importPaymentFile(Buffer.from(csv), filename, actor);

    const creanceRepoCalls = vi
      .mocked(mockManager.getRepository)
      .mock.calls.filter((call) => (call[0] as { name: string })?.name === "Creance");
    expect(creanceRepoCalls).toHaveLength(0);
  });

  test("payment processing does not modify Creance.engagedAmount", async () => {
    const csv = mockCsv([validRow({ montant_payer: "10000.00" })]);
    accountRepo.findOne.mockResolvedValue(mockAccount());

    await PaymentImportService.importPaymentFile(Buffer.from(csv), filename, actor);

    const creanceRepoCalls = vi
      .mocked(mockManager.getRepository)
      .mock.calls.filter((call) => (call[0] as { name: string })?.name === "Creance");
    expect(creanceRepoCalls).toHaveLength(0);
  });

  test("payment processing does not modify recoveryProcessVersionId", async () => {
    const csv = mockCsv([validRow()]);
    accountRepo.findOne.mockResolvedValue(mockAccount());

    await PaymentImportService.importPaymentFile(Buffer.from(csv), filename, actor);

    const creanceRepoCalls = vi
      .mocked(mockManager.getRepository)
      .mock.calls.filter((call) => (call[0] as { name: string })?.name === "Creance");
    expect(creanceRepoCalls).toHaveLength(0);
  });

  test("payment processing does not modify relanceStepIndex", async () => {
    const csv = mockCsv([validRow()]);
    accountRepo.findOne.mockResolvedValue(mockAccount());

    await PaymentImportService.importPaymentFile(Buffer.from(csv), filename, actor);

    const creanceRepoCalls = vi
      .mocked(mockManager.getRepository)
      .mock.calls.filter((call) => (call[0] as { name: string })?.name === "Creance");
    expect(creanceRepoCalls).toHaveLength(0);
  });

  test("partial payment remains only in the Payment ledger — Creance.amount untouched", async () => {
    // Scenario: Creance.amount = 50000, payment = 20000. The payment is
    // stored, but Creance.amount is NOT decremented. The billing feed
    // remains authoritative for the current outstanding balance.
    const csv = mockCsv([validRow({ montant_payer: "20000.00" })]);
    accountRepo.findOne.mockResolvedValue(mockAccount());

    const result = await PaymentImportService.importPaymentFile(
      Buffer.from(csv),
      filename,
      actor,
    );

    expect(result.recordsImported).toBe(1);
    const savedPayment = paymentRepo.save.mock.calls[0]![0] as { amount: Decimal };
    expect(savedPayment.amount.toFixed(2)).toBe("20000.00");
    // No Creance repo was touched — amount was not decremented.
    const creanceRepoCalls = vi
      .mocked(mockManager.getRepository)
      .mock.calls.filter((call) => (call[0] as { name: string })?.name === "Creance");
    expect(creanceRepoCalls).toHaveLength(0);
  });

  test("full payment does not automatically create a fake status transition", async () => {
    // Scenario: current billing amount = 20000, payment = 20000. The
    // payment is stored, but Creance.status is NOT changed to PAID. The
    // billing feed remains authoritative for status transitions.
    const csv = mockCsv([validRow({ montant_payer: "20000.00" })]);
    accountRepo.findOne.mockResolvedValue(mockAccount());

    const result = await PaymentImportService.importPaymentFile(
      Buffer.from(csv),
      filename,
      actor,
    );

    expect(result.recordsImported).toBe(1);
    // No Creance repo was touched — status was not changed.
    const creanceRepoCalls = vi
      .mocked(mockManager.getRepository)
      .mock.calls.filter((call) => (call[0] as { name: string })?.name === "Creance");
    expect(creanceRepoCalls).toHaveLength(0);
  });

  test("account with no active Creance can still receive a Payment", async () => {
    const csv = mockCsv([validRow({ montant_payer: "1500.00" })]);
    accountRepo.findOne.mockResolvedValue(mockAccount());
    findActiveCreanceForAccount.mockResolvedValue(null);

    const result = await PaymentImportService.importPaymentFile(
      Buffer.from(csv),
      filename,
      actor,
    );

    // The payment is still valid and persisted.
    expect(result.recordsImported).toBe(1);
    expect(result.recordsUnmatched).toBe(0);
    expect(result.recordsFailed).toBe(0);
    expect(paymentRepo.save).toHaveBeenCalledTimes(1);
    // The "no active Creance" situation is counted but NOT treated as failure.
    expect(result.recordsWithoutActiveCreance).toBe(1);
    expect(result.status).toBe("SUCCESS");
  });

  test("recordsWithoutActiveCreance is 0 when an active Creance exists", async () => {
    const csv = mockCsv([validRow()]);
    accountRepo.findOne.mockResolvedValue(mockAccount());
    findActiveCreanceForAccount.mockResolvedValue({
      id: "creance-active",
      status: "IN_PROGRESS",
    });

    const result = await PaymentImportService.importPaymentFile(
      Buffer.from(csv),
      filename,
      actor,
    );

    expect(result.recordsWithoutActiveCreance).toBe(0);
  });

  test("payment never reopens terminal Creances — no Creance repo accessed", async () => {
    // Even when findActiveCreanceForAccount returns null (no active Creance),
    // the import never creates, reopens, or touches a terminal Creance. The
    // mocked helper returns null and the service simply counts the row.
    const csv = mockCsv([validRow()]);
    accountRepo.findOne.mockResolvedValue(mockAccount());
    findActiveCreanceForAccount.mockResolvedValue(null);

    await PaymentImportService.importPaymentFile(Buffer.from(csv), filename, actor);

    const creanceRepoCalls = vi
      .mocked(mockManager.getRepository)
      .mock.calls.filter((call) => (call[0] as { name: string })?.name === "Creance");
    expect(creanceRepoCalls).toHaveLength(0);
  });

  test("Payments are immutable — no update or delete path in the service", async () => {
    const csv = mockCsv([validRow()]);
    accountRepo.findOne.mockResolvedValue(mockAccount());

    await PaymentImportService.importPaymentFile(Buffer.from(csv), filename, actor);

    // The Payment repo is only ever called with create + save (insert).
    // The service never calls update or delete on Payment.
    expect(paymentRepo.update).not.toHaveBeenCalled();
    expect(paymentRepo.delete).not.toHaveBeenCalled();
  });

  test("audit payload includes recordsWithoutActiveCreance", async () => {
    const csv = mockCsv([validRow()]);
    accountRepo.findOne.mockResolvedValue(mockAccount());
    findActiveCreanceForAccount.mockResolvedValue(null);

    await PaymentImportService.importPaymentFile(Buffer.from(csv), filename, actor);

    const auditCall = vi.mocked(audit).mock.calls.find(
      (call) => call[0].action === AUDIT_ACTIONS.PAYMENT_IMPORT_COMPLETED,
    );
    expect(auditCall).toBeDefined();
    expect(auditCall![0].payload).toMatchObject({
      recordsWithoutActiveCreance: 1,
    });
  });
});
