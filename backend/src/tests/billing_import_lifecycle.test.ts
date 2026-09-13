import { beforeEach, describe, expect, test, vi } from "vitest";
import { Decimal } from "decimal.js";
import type { EntityManager } from "typeorm";
import { Account } from "../entities/Account.js";
import { Client } from "../entities/Client.js";
import { Creance, type CreanceStatus } from "../entities/Creance.js";
import { Payment } from "../entities/Payment.js";
import { importRow } from "../modules/billing-import/billing-import.service.js";
import type { ParsedBillingRow } from "../modules/billing-import/billing-import.types.js";
import { CreancesService } from "../modules/creances/creances.service.js";
import { DEFAULT_RECOVERY_VERSION_ORDER } from "../constants/defaultRecoveryProcess.js";
import { AddAccountLifecycleAndCurrentCreanceGuard1788300000000 } from "../migrations/1788300000000_add_account_lifecycle_and_current_creance_guard.js";

vi.mock("../config/data-source.js", () => ({
  AppDataSource: {
    getRepository: vi.fn(),
  },
}));

const { mockSelectRecoveryProcessVersion } = vi.hoisted(() => ({
  mockSelectRecoveryProcessVersion: vi.fn().mockResolvedValue("00000000-0000-0000-0000-0000000000D1"),
}));
vi.mock("../modules/recovery-processes/recovery-processes.selector.js", () => ({
  selectRecoveryProcessVersion: mockSelectRecoveryProcessVersion,
}));

const row = (amount = "250.00", unpaidCount = 2): ParsedBillingRow => ({
  rowNumber: 2,
  custcode: "CUST-1",
  nomCompte: "Client",
  prenomCompte: "Test",
  wilaya: null,
  address: null,
  csType: "INDIVIDUAL",
  csGroup: null,
  cardNum: "CARD-1",
  numRegistre: null,
  totFactureIn: new Decimal(amount),
  nbreFactureImpayer: unpaidCount,
  montantEng: new Decimal(10),
  reasonBlacklist: null,
  commercialCode: null,
  accountActiveDate: null,
  accountSnapshotDeactDate: null,
  totalFactureRaw: null,
  totalFactureDp: null,
  totalFactureCo: null,
  paidInvoiceCount: null,
  totalGcRaw: null,
  referenceBL: "REF-1",
  birthdate: new Date("1990-01-01"),
});

const counters = () => ({
  clientsCreated: 0,
  accountsCreated: 0,
  accountsUpdated: 0,
  creancesCreated: 0,
  creancesUpdated: 0,
  multiCreanceAccountsFound: 0,
});

const account = () => ({
  id: "account-1",
  phone: null,
  client: { type: "INDIVIDUAL" },
});

const creance = (status: CreanceStatus, id = "current-1") => ({
  id,
  accountId: "account-1",
  amount: new Decimal(400),
  originalAmount: new Decimal(500),
  status,
  assignedUserId: "user-1",
  recoveryProcessVersionId: DEFAULT_RECOVERY_VERSION_ORDER[3],
  relanceStepIndex: 3,
  relanceStepUpdatedAt: new Date("2026-08-01"),
  createdAt: new Date("2026-01-01"),
  account: {
    id: "account-1",
    custcode: "CUST-1",
    client: { type: "INDIVIDUAL", lastName: "Client", firstName: "Test" },
  },
});

const repository = () => ({
  findOne: vi.fn(),
  find: vi.fn(),
  update: vi.fn().mockResolvedValue(undefined),
  create: vi.fn((value) => value),
  save: vi.fn(async (value) => ({ id: "saved-1", ...value })),
  createQueryBuilder: vi.fn(),
});

describe("billing import account recovery lifecycle", () => {
  let accountRepo: ReturnType<typeof repository>;
  let creanceRepo: ReturnType<typeof repository>;
  let clientRepo: ReturnType<typeof repository>;
  let manager: EntityManager;

  beforeEach(() => {
    vi.restoreAllMocks();
    accountRepo = repository();
    creanceRepo = repository();
    clientRepo = repository();
    manager = {
      getRepository: vi.fn((entity) => {
        if (entity === Account) return accountRepo;
        if (entity === Creance) return creanceRepo;
        if (entity === Client) return clientRepo;
        if (entity === Payment) throw new Error("Payments must not be accessed");
        throw new Error("Unexpected repository");
      }),
    } as unknown as EntityManager;
    vi.spyOn(CreancesService, "guardOneActiveCreancePerAccount").mockResolvedValue();
  });

  test("A. Account with no Creance: billing import creates one Creance", async () => {
    accountRepo.findOne.mockResolvedValue(account());
    creanceRepo.find.mockResolvedValue([]);

    await importRow(manager, row(), new Map(), new Map(), counters());

    expect(accountRepo.findOne).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({ id: true, phone: true }),
      }),
    );
    expect(creanceRepo.save).toHaveBeenCalledTimes(1);
    expect(creanceRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "PENDING",
        originalAmount: new Decimal(250),
        recoveryProcessVersionId: DEFAULT_RECOVERY_VERSION_ORDER[3],
        relanceStepIndex: 0,
        relanceStepUpdatedAt: expect.any(Date),
      }),
    );
    expect(accountRepo.update).toHaveBeenCalledWith(
      { id: "account-1" },
      expect.not.objectContaining({ status: expect.any(String) }),
    );
  });

  test("B. Account with active Creance: billing import updates the same Creance ID, does not create another", async () => {
    const current = creance("IN_PROGRESS");
    accountRepo.findOne.mockResolvedValue(account());
    creanceRepo.find.mockResolvedValue([current]);

    await importRow(manager, row("300.00"), new Map(), new Map(), counters());

    expect(creanceRepo.save).not.toHaveBeenCalled();
    expect(creanceRepo.update).toHaveBeenCalledTimes(1);
    expect(creanceRepo.update).toHaveBeenCalledWith(
      { id: current.id },
      expect.any(Object),
    );
  });

  test("C. Existing active Creance with changed billing amount: originalAmount becomes the latest billing amount", async () => {
    const current = creance("IN_PROGRESS");
    accountRepo.findOne.mockResolvedValue(account());
    creanceRepo.find.mockResolvedValue([current]);

    await importRow(manager, row("300.00"), new Map(), new Map(), counters());

    expect(creanceRepo.update).toHaveBeenCalledWith(
      { id: current.id },
      expect.objectContaining({
        amount: new Decimal(300),
        originalAmount: new Decimal(300),
      }),
    );
  });

  test("D. Existing active Creance with changed unpaid invoice count: billing fields are refreshed", async () => {
    const current = creance("PENDING");
    accountRepo.findOne.mockResolvedValue(account());
    creanceRepo.find.mockResolvedValue([current]);

    await importRow(manager, row("250.00", 5), new Map(), new Map(), counters());

    expect(creanceRepo.update).toHaveBeenCalledWith(
      { id: current.id },
      expect.objectContaining({
        unpaidInvoiceCount: 5,
        amount: new Decimal(250),
        originalAmount: new Decimal(250),
      }),
    );
  });

  test("E. Existing active Creance: status remains unchanged", async () => {
    const current = creance("DISPUTED");
    accountRepo.findOne.mockResolvedValue(account());
    creanceRepo.find.mockResolvedValue([current]);

    await importRow(manager, row(), new Map(), new Map(), counters());

    const update = creanceRepo.update.mock.calls[0][1];
    expect(update).not.toHaveProperty("status");
  });

  test("F. Existing active Creance: assignment remains unchanged", async () => {
    const current = creance("IN_PROGRESS");
    accountRepo.findOne.mockResolvedValue(account());
    creanceRepo.find.mockResolvedValue([current]);

    await importRow(manager, row(), new Map(), new Map(), counters());

    const update = creanceRepo.update.mock.calls[0][1];
    expect(update).not.toHaveProperty("assignedUserId");
  });

  test("G. Existing active Creance: recoveryProcessVersionId remains unchanged", async () => {
    const current = creance("IN_PROGRESS");
    accountRepo.findOne.mockResolvedValue(account());
    creanceRepo.find.mockResolvedValue([current]);

    await importRow(manager, row(), new Map(), new Map(), counters());

    const update = creanceRepo.update.mock.calls[0][1];
    expect(update).not.toHaveProperty("recoveryProcessVersionId");
  });

  test("H. Existing active Creance: relanceStepIndex remains unchanged", async () => {
    const current = creance("IN_PROGRESS");
    accountRepo.findOne.mockResolvedValue(account());
    creanceRepo.find.mockResolvedValue([current]);

    await importRow(manager, row(), new Map(), new Map(), counters());

    const update = creanceRepo.update.mock.calls[0][1];
    expect(update).not.toHaveProperty("relanceStepIndex");
  });

  test("I. Existing active Creance with historical payments: payment records remain untouched", async () => {
    const current = creance("IN_PROGRESS");
    accountRepo.findOne.mockResolvedValue(account());
    creanceRepo.find.mockResolvedValue([current]);

    await importRow(manager, row(), new Map(), new Map(), counters());

    // Billing refresh never touches the Payment repository or records.
    expect(manager.getRepository).not.toHaveBeenCalledWith(Payment);
  });

  test("J. Only terminal Creances exist: billing import creates a new Creance", async () => {
    const historical = creance("PAID", "historical-1");
    accountRepo.findOne.mockResolvedValue(account());
    creanceRepo.find.mockResolvedValue([historical]);

    await importRow(manager, row(), new Map(), new Map(), counters());

    expect(creanceRepo.save).toHaveBeenCalledTimes(1);
    expect(creanceRepo.update).not.toHaveBeenCalled();
    expect(creanceRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "PENDING",
        accountId: "account-1",
        originalAmount: new Decimal(250),
      }),
    );
  });

  test("K. Multiple active Creances: import fails safely and does not arbitrarily select one", async () => {
    accountRepo.findOne.mockResolvedValue(account());
    creanceRepo.find.mockResolvedValue([
      creance("PENDING", "current-1"),
      creance("IN_PROGRESS", "current-2"),
    ]);

    await expect(
      importRow(manager, row(), new Map(), new Map(), counters()),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(accountRepo.update).not.toHaveBeenCalled();
    expect(creanceRepo.update).not.toHaveBeenCalled();
    expect(creanceRepo.save).not.toHaveBeenCalled();
  });

  test("L. Account.status no longer exists: the import never reads or writes it", async () => {
    const current = creance("IN_PROGRESS");
    accountRepo.findOne.mockResolvedValue(account());
    creanceRepo.find.mockResolvedValue([current]);

    await importRow(manager, row(), new Map(), new Map(), counters());

    expect(accountRepo.findOne).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.not.objectContaining({ status: true }),
      }),
    );
    expect(accountRepo.update).toHaveBeenCalledWith(
      { id: "account-1" },
      expect.not.objectContaining({ status: expect.any(String) }),
    );
  });

  test("M. new accounts are created with one initialized creance and no Account.status", async () => {
    accountRepo.findOne.mockResolvedValue(null);
    clientRepo.findOne.mockResolvedValue({ id: "client-1" });
    accountRepo.save.mockImplementation(async (value) => ({ id: "account-new", phone: null, ...value }));

    await importRow(manager, row(), new Map(), new Map(), counters());

    expect(accountRepo.create).toHaveBeenCalledWith(
      expect.not.objectContaining({ status: expect.any(String) }),
    );
    expect(creanceRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: "account-new",
        status: "PENDING",
        originalAmount: new Decimal(250),
        relanceStepIndex: 0,
        relanceStepUpdatedAt: expect.any(Date),
      }),
    );
  });

  test("migration adds a database uniqueness guard for active creances", async () => {
    const queryRunner = { query: vi.fn().mockResolvedValue(undefined) };

    await new AddAccountLifecycleAndCurrentCreanceGuard1788300000000().up(
      queryRunner as never,
    );

    expect(queryRunner.query).toHaveBeenCalledWith(
      expect.stringContaining('CREATE UNIQUE INDEX "UQ_CREANCE_CURRENT_ACCOUNT"'),
    );
  });
});
