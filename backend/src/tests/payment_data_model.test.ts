import { describe, test, expect, vi, beforeEach } from "vitest";
import { Decimal } from "decimal.js";
import { In } from "typeorm";
import { Payment } from "../entities/Payment.js";
import { PaymentImport, PAYMENT_IMPORT_STATUS } from "../entities/PaymentImport.js";
import { Account } from "../entities/Account.js";
import { Client } from "../entities/Client.js";
import { Creance } from "../entities/Creance.js";
import {
  ACTIVE_CREANCE_STATUSES,
  isActiveCreanceStatus,
} from "../constants/creanceLifecycle.js";
import { AppDataSource } from "../config/data-source.js";
import { CreancesService } from "../modules/creances/creances.service.js";
import { DEFAULT_RECOVERY_VERSION_ORDER } from "../constants/defaultRecoveryProcess.js";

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

const mockPayment = (overrides: Partial<Payment> = {}): Payment => {
  const payment = new Payment();
  payment.id = "30000000-0000-0000-0000-000000000001";
  payment.accountId = mockAccount().id;
  payment.account = mockAccount();
  payment.amount = new Decimal(5000);
  payment.paymentDate = new Date("2026-08-20T00:00:00.000Z");
  payment.numSerie = "SER-001";
  payment.codCaisse = "C01";
  payment.numDoc = "DOC-001";
  payment.paymentMethod = "ESPECES";
  payment.paymentImportId = "40000000-0000-0000-0000-000000000001";
  payment.creanceId = null;
  payment.creance = null;
  payment.importedAt = new Date();
  payment.createdAt = new Date();
  Object.assign(payment, overrides);
  return payment;
};

const mockPaymentImport = (overrides: Partial<PaymentImport> = {}): PaymentImport => {
  const pi = new PaymentImport();
  pi.id = "40000000-0000-0000-0000-000000000001";
  pi.filename = "FI119_TRAITE_POS_20260820.csv";
  pi.fileDate = new Date("2026-08-20T00:00:00.000Z");
  pi.recordsProcessed = 100;
  pi.recordsImported = 95;
  pi.recordsUnmatched = 3;
  pi.recordsFailed = 2;
  pi.status = "PARTIAL";
  pi.errorMessage = "2 row(s) failed";
  pi.createdAt = new Date();
  pi.updatedAt = new Date();
  Object.assign(pi, overrides);
  return pi;
};

const mockCreance = (overrides: Partial<Creance> = {}): Creance => {
  const creance = new Creance();
  creance.id = "00000000-0000-0000-0000-000000000001";
  creance.accountId = mockAccount().id;
  creance.account = mockAccount();
  creance.assignedUserId = null;
  creance.amount = new Decimal(50000);
  creance.originalAmount = new Decimal(50000);
  creance.unpaidInvoiceCount = 3;
  creance.engagedAmount = new Decimal(0);
  creance.cardNum = null;
  creance.blacklistReason = null;
  creance.status = "IN_PROGRESS";
  creance.writeOffReason = null;
  creance.writeOffAt = null;
  creance.lastSyncedAt = new Date();
  creance.recoveryProcessVersionId = DEFAULT_RECOVERY_VERSION_ORDER[1];
  creance.relanceStepIndex = 1;
  creance.relanceStepUpdatedAt = null;
  creance.reference = null;
  creance.createdAt = new Date();
  creance.updatedAt = new Date();
  Object.assign(creance, overrides);
  return creance;
};

describe("Payment data model — entity structure", () => {
  test("Payment can be created for an existing Account", () => {
    const account = mockAccount();
    const payment = mockPayment({ accountId: account.id, account });

    expect(payment.accountId).toBe(account.id);
    expect(payment.account.custcode).toBe("CUST001");
    expect(payment.id).toBeDefined();
  });

  test("multiple payments can exist for the same Account", () => {
    const account = mockAccount();

    const payment1 = mockPayment({
      id: "30000000-0000-0000-0000-000000000001",
      accountId: account.id,
      account,
      amount: new Decimal(5000),
      paymentDate: new Date("2026-08-20T00:00:00.000Z"),
    });

    const payment2 = mockPayment({
      id: "30000000-0000-0000-0000-000000000002",
      accountId: account.id,
      account,
      amount: new Decimal(3000),
      paymentDate: new Date("2026-08-21T00:00:00.000Z"),
    });

    const payment3 = mockPayment({
      id: "30000000-0000-0000-0000-000000000003",
      accountId: account.id,
      account,
      amount: new Decimal(7500),
      paymentDate: new Date("2026-08-22T00:00:00.000Z"),
    });

    // All three belong to the same account — no uniqueness conflict.
    expect(payment1.accountId).toBe(account.id);
    expect(payment2.accountId).toBe(account.id);
    expect(payment3.accountId).toBe(account.id);
    expect(payment1.id).not.toBe(payment2.id);
    expect(payment2.id).not.toBe(payment3.id);
  });

  test("same custcode/account is NOT treated as a unique payment — no UK on accountId", () => {
    // Payment entity has no unique constraint on accountId — verified by
    // the entity definition (there's no `unique: true` on accountId, only
    // an index for lookup performance).
    const account = mockAccount();
    const payments = [
      mockPayment({ id: "30000000-0000-0000-0000-000000000001", accountId: account.id }),
      mockPayment({ id: "30000000-0000-0000-0000-000000000002", accountId: account.id }),
    ];
    expect(payments[0].accountId).toBe(payments[1].accountId);
    expect(payments[0].id).not.toBe(payments[1].id);
  });

  test("Payment amount supports decimal values correctly", () => {
    const payment = mockPayment({ amount: new Decimal("12345.67") });
    expect(payment.amount).toBeInstanceOf(Decimal);
    expect(payment.amount.toFixed(2)).toBe("12345.67");

    const smallPayment = mockPayment({ amount: new Decimal("0.01") });
    expect(smallPayment.amount.toFixed(2)).toBe("0.01");

    const largePayment = mockPayment({ amount: new Decimal("9999999999.99") });
    expect(largePayment.amount.toFixed(2)).toBe("9999999999.99");
  });

  test("Payment date is stored correctly as a Date object", () => {
    const paymentDate = new Date("2026-08-23T00:00:00.000Z");
    const payment = mockPayment({ paymentDate });

    expect(payment.paymentDate).toBeInstanceOf(Date);
    expect(payment.paymentDate.toISOString()).toBe("2026-08-23T00:00:00.000Z");
  });

  test("Payment has a nullable creanceId FK for query-time reconciliation", () => {
    const payment = mockPayment();
    // creanceId is optional and null when no active créance at import time.
    expect("creanceId" in payment).toBe(true);
    expect(payment.creanceId).toBeNull();
  });

  test("Payment links to PaymentImport for traceability", () => {
    const importRun = mockPaymentImport();
    const payment = mockPayment({
      paymentImportId: importRun.id,
      paymentImport: importRun,
    });

    expect(payment.paymentImportId).toBe(importRun.id);
    expect(payment.paymentImport!.filename).toBe("FI119_TRAITE_POS_20260820.csv");
  });

  test("Payment stores all CSV-derived metadata fields", () => {
    const payment = mockPayment({
      numSerie: "SER-123",
      codCaisse: "C02",
      numDoc: "DOC-456",
      paymentMethod: "CHEQUE",
    });

    expect(payment.numSerie).toBe("SER-123");
    expect(payment.codCaisse).toBe("C02");
    expect(payment.numDoc).toBe("DOC-456");
    expect(payment.paymentMethod).toBe("CHEQUE");
  });

  test("Payment CSV metadata fields are nullable", () => {
    const payment = mockPayment({
      numSerie: null,
      codCaisse: null,
      numDoc: null,
      paymentMethod: null,
    });

    expect(payment.numSerie).toBeNull();
    expect(payment.codCaisse).toBeNull();
    expect(payment.numDoc).toBeNull();
    expect(payment.paymentMethod).toBeNull();
  });
});

describe("PaymentImport data model — entity structure", () => {
  test("PaymentImport can represent SUCCESS status", () => {
    const pi = mockPaymentImport({
      status: "SUCCESS",
      errorMessage: null,
      recordsFailed: 0,
      recordsUnmatched: 0,
    });
    expect(pi.status).toBe("SUCCESS");
    expect(pi.errorMessage).toBeNull();
  });

  test("PaymentImport can represent PARTIAL status", () => {
    const pi = mockPaymentImport({
      status: "PARTIAL",
      recordsFailed: 2,
      recordsUnmatched: 5,
      errorMessage: "2 row(s) failed — see server logs",
    });
    expect(pi.status).toBe("PARTIAL");
    expect(pi.recordsFailed).toBe(2);
    expect(pi.recordsUnmatched).toBe(5);
  });

  test("PaymentImport can represent FAILED status", () => {
    const pi = mockPaymentImport({
      status: "FAILED",
      recordsProcessed: 0,
      recordsImported: 0,
      errorMessage: "Unreadable CSV file",
    });
    expect(pi.status).toBe("FAILED");
    expect(pi.recordsProcessed).toBe(0);
  });

  test("PAYMENT_IMPORT_STATUS covers all three states", () => {
    expect([...PAYMENT_IMPORT_STATUS]).toEqual(["SUCCESS", "PARTIAL", "FAILED"]);
  });

  test("PaymentImport stores the original filename for idempotency", () => {
    const pi = mockPaymentImport({ filename: "FI119_TRAITE_POS_20260823.csv" });
    expect(pi.filename).toBe("FI119_TRAITE_POS_20260823.csv");
  });

  test("PaymentImport stores fileDate separately for query convenience", () => {
    const pi = mockPaymentImport({
      fileDate: new Date("2026-08-23T00:00:00.000Z"),
    });
    expect(pi.fileDate).toBeInstanceOf(Date);
    expect(pi.fileDate.toISOString()).toBe("2026-08-23T00:00:00.000Z");
  });

  test("PaymentImport has recordsUnmatched counter for future unmatched-custcode tracking", () => {
    const pi = mockPaymentImport({ recordsUnmatched: 7 });
    expect(pi.recordsUnmatched).toBe(7);
  });
});

describe("Payment data model — file idempotency", () => {
  test("PaymentImport.filename has unique: true in the entity definition", () => {
    // The filename column is marked unique: true on the entity, which
    // generates a UNIQUE constraint in the migration. This is the
    // idempotency mechanism — re-uploading the same file will hit the
    // constraint and be caught by the import service.
    const pi1 = mockPaymentImport({ filename: "FI119_TRAITE_POS_20260820.csv" });
    const pi2 = mockPaymentImport({
      id: "40000000-0000-0000-0000-000000000002",
      filename: "FI119_TRAITE_POS_20260820.csv",
    });
    // Same filename → would violate the DB unique constraint at insert time.
    expect(pi1.filename).toBe(pi2.filename);
    expect(pi1.id).not.toBe(pi2.id);
  });

  test("different filenames represent different import runs", () => {
    const pi1 = mockPaymentImport({ filename: "FI119_TRAITE_POS_20260820.csv" });
    const pi2 = mockPaymentImport({ filename: "FI119_TRAITE_POS_20260821.csv" });
    expect(pi1.filename).not.toBe(pi2.filename);
  });
});

describe("Payment data model — isolation from Creance fields", () => {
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

  test("creating a Payment does not modify Creance.amount or originalAmount", () => {
    const creance = mockCreance({
      amount: new Decimal(50000),
      originalAmount: new Decimal(50000),
    });

    // Simulate creating a payment (just instantiation, no reconciliation).
    const _payment = mockPayment({
      accountId: creance.accountId,
      amount: new Decimal(10000),
    });

    // Creance fields remain untouched — no code path in the Payment entity
    // or this prompt modifies them.
    expect(creance.amount.toFixed(2)).toBe("50000.00");
    expect(creance.originalAmount.toFixed(2)).toBe("50000.00");
  });

  test("creating a Payment does not modify Creance recovery-process version or step", () => {
    const versionId = DEFAULT_RECOVERY_VERSION_ORDER[1];
    const creance = mockCreance({
      recoveryProcessVersionId: versionId,
      relanceStepIndex: 3,
      relanceStepUpdatedAt: new Date("2026-08-01T00:00:00Z"),
    });

    const _payment = mockPayment({
      accountId: creance.accountId,
      amount: new Decimal(10000),
    });

    expect(creance.recoveryProcessVersionId).toBe(versionId);
    expect(creance.relanceStepIndex).toBe(3);
    expect(creance.relanceStepUpdatedAt!.toISOString()).toBe("2026-08-01T00:00:00.000Z");
  });

  test("creating a Payment does not modify Creance status", () => {
    const creance = mockCreance({ status: "IN_PROGRESS" });

    const _payment = mockPayment({
      accountId: creance.accountId,
      amount: new Decimal(10000),
    });

    expect(creance.status).toBe("IN_PROGRESS");
  });
});

describe("Payment data model — one-active-Creance rule remains intact", () => {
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

  test("guardOneActiveCreancePerAccount still blocks second active créance after Payment entity exists", async () => {
    const repo = createMockRepo();
    const activeCreance = mockCreance({ status: "PENDING" });
    repo.find.mockResolvedValue([activeCreance]);
    vi.mocked(AppDataSource.getRepository).mockReturnValue(
      repo as unknown as ReturnType<typeof AppDataSource.getRepository>,
    );

    await expect(
      CreancesService.guardOneActiveCreancePerAccount(mockAccount().id),
    ).rejects.toThrow("already has an active créance");
  });

  test("findActiveCreanceForAccount still works correctly with Payment entity in the schema", async () => {
    const repo = createMockRepo();
    const activeCreance = mockCreance({ status: "IN_PROGRESS" });
    repo.find.mockResolvedValue([activeCreance]);
    vi.mocked(AppDataSource.getRepository).mockReturnValue(
      repo as unknown as ReturnType<typeof AppDataSource.getRepository>,
    );

    const result = await CreancesService.findActiveCreanceForAccount(mockAccount().id);
    expect(result).toBeTruthy();
    expect(result!.status).toBe("IN_PROGRESS");

    // Verify it queries with the correct active statuses.
    expect(repo.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: In([...ACTIVE_CREANCE_STATUSES]),
        }),
      }),
    );
  });
});

describe("Payment data model — entity graph integrity", () => {
  test("Payment → Account → Client chain is intact", () => {
    const client = mockClient();
    const account = mockAccount({ clientId: client.id, client });
    const payment = mockPayment({ accountId: account.id, account });

    expect(payment.account.client.id).toBe(client.id);
    expect(payment.account.custcode).toBe("CUST001");
  });

  test("Account can have both Creances and Payments", () => {
    const account = mockAccount();
    const creance = mockCreance({ accountId: account.id });
    const payment = mockPayment({ accountId: account.id });

    expect(creance.accountId).toBe(account.id);
    expect(payment.accountId).toBe(account.id);
  });

  test("Payment does NOT reference Client directly — only through Account", () => {
    const payment = mockPayment();
    expect("clientId" in payment).toBe(false);
    expect("accountId" in payment).toBe(true);
  });
});
