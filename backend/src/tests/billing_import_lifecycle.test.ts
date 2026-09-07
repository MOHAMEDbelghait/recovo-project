import { beforeEach, describe, expect, test, vi } from "vitest";
import { Decimal } from "decimal.js";
import type { EntityManager } from "typeorm";
import { Account, type AccountStatus } from "../entities/Account.js";
import { Client } from "../entities/Client.js";
import { Creance, type CreanceStatus } from "../entities/Creance.js";
import { Payment } from "../entities/Payment.js";
import { importRow } from "../modules/billing-import/billing-import.service.js";
import type { ParsedBillingRow } from "../modules/billing-import/billing-import.types.js";
import { CreancesService } from "../modules/creances/creances.service.js";
import { AddAccountLifecycleAndCurrentCreanceGuard1788300000000 } from "../migrations/1788300000000_add_account_lifecycle_and_current_creance_guard.js";

const row = (amount = "250.00"): ParsedBillingRow => ({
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
  nbreFactureImpayer: 2,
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

const account = (status: AccountStatus) => ({
  id: "account-1",
  phone: null,
  status,
});

const creance = (status: CreanceStatus, id = "current-1") => ({
  id,
  accountId: "account-1",
  amount: new Decimal(400),
  originalAmount: new Decimal(500),
  status,
  assignedUserId: "user-1",
  relanceTrackId: "TRACK_D",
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

  test("ACTIVE creates one initialized creance and becomes DEACTIVATED", async () => {
    accountRepo.findOne.mockResolvedValue(account("ACTIVE"));
    creanceRepo.find.mockResolvedValue([]);

    await importRow(manager, row(), new Map(), new Map(), counters());

    expect(accountRepo.findOne).toHaveBeenCalledWith(expect.objectContaining({
      select: expect.objectContaining({ status: true }),
      lock: { mode: "pessimistic_write" },
    }));
    expect(creanceRepo.save).toHaveBeenCalledTimes(1);
    expect(creanceRepo.create).toHaveBeenCalledWith(expect.objectContaining({
      status: "PENDING",
      originalAmount: new Decimal(250),
      relanceTrackId: "TRACK_D",
      relanceStepIndex: 0,
      relanceStepUpdatedAt: null,
    }));
    expect(accountRepo.update).toHaveBeenCalledWith(
      { id: "account-1" },
      expect.objectContaining({ status: "DEACTIVATED" }),
    );
  });

  test.each(["ACTIVE_WITH_DEBTS", "DEACTIVATED"] as const)(
    "%s updates the current creance without creating another",
    async (status) => {
      const current = creance("IN_PROGRESS");
      accountRepo.findOne.mockResolvedValue(account(status));
      creanceRepo.find.mockResolvedValue([current]);

      await importRow(manager, row("300.00"), new Map(), new Map(), counters());

      expect(creanceRepo.save).not.toHaveBeenCalled();
      expect(creanceRepo.update).toHaveBeenCalledTimes(1);
      expect(creanceRepo.update).toHaveBeenCalledWith(
        { id: current.id },
        expect.objectContaining({ amount: new Decimal(300) }),
      );
      const update = creanceRepo.update.mock.calls[0][1];
      expect(update).not.toHaveProperty("originalAmount");
      expect(update).not.toHaveProperty("status");
      expect(update).not.toHaveProperty("assignedUserId");
      expect(update).not.toHaveProperty("relanceTrackId");
      expect(update).not.toHaveProperty("relanceStepIndex");
      expect(update).not.toHaveProperty("relanceStepUpdatedAt");
      expect(accountRepo.update).toHaveBeenCalledWith(
        { id: "account-1" },
        expect.objectContaining({ status: "DEACTIVATED" }),
      );
    },
  );

  test("ACTIVE with terminal history creates a new cycle without touching history", async () => {
    const historical = creance("PAID", "historical-1");
    accountRepo.findOne.mockResolvedValue(account("ACTIVE"));
    creanceRepo.find.mockResolvedValue([historical]);

    await importRow(manager, row(), new Map(), new Map(), counters());

    expect(creanceRepo.save).toHaveBeenCalledTimes(1);
    expect(creanceRepo.update).not.toHaveBeenCalled();
  });

  test.each(["ACTIVE_WITH_DEBTS", "DEACTIVATED"] as const)(
    "%s selects the unresolved creance and leaves terminal history untouched",
    async (status) => {
      const historical = creance("WRITTEN_OFF", "historical-1");
      const current = creance("DISPUTED", "current-1");
      accountRepo.findOne.mockResolvedValue(account(status));
      creanceRepo.find.mockResolvedValue([historical, current]);

      await importRow(manager, row(), new Map(), new Map(), counters());

      expect(creanceRepo.update).toHaveBeenCalledWith(
        { id: "current-1" },
        expect.any(Object),
      );
      expect(creanceRepo.update).not.toHaveBeenCalledWith(
        { id: "historical-1" },
        expect.any(Object),
      );
      expect(creanceRepo.save).not.toHaveBeenCalled();
    },
  );

  test.each(["ACTIVE_WITH_DEBTS", "DEACTIVATED"] as const)(
    "%s without exactly one current creance fails without writes",
    async (status) => {
      accountRepo.findOne.mockResolvedValue(account(status));
      creanceRepo.find.mockResolvedValue([creance("PAID", "historical-1")]);

      await expect(
        importRow(manager, row(), new Map(), new Map(), counters()),
      ).rejects.toMatchObject({ statusCode: 409 });
      expect(accountRepo.update).not.toHaveBeenCalled();
      expect(creanceRepo.save).not.toHaveBeenCalled();
      expect(creanceRepo.update).not.toHaveBeenCalled();
    },
  );

  test("multiple current creances fail safely without selecting the latest", async () => {
    accountRepo.findOne.mockResolvedValue(account("DEACTIVATED"));
    creanceRepo.find.mockResolvedValue([
      creance("PENDING", "current-1"),
      creance("IN_PROGRESS", "current-2"),
    ]);

    await expect(
      importRow(manager, row(), new Map(), new Map(), counters()),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(accountRepo.update).not.toHaveBeenCalled();
    expect(creanceRepo.update).not.toHaveBeenCalled();
  });

  test("new accounts are created DEACTIVATED with one initialized creance", async () => {
    accountRepo.findOne.mockResolvedValue(null);
    clientRepo.findOne.mockResolvedValue({ id: "client-1" });
    accountRepo.save.mockImplementation(async (value) => ({ id: "account-new", phone: null, ...value }));

    await importRow(manager, row(), new Map(), new Map(), counters());

    expect(accountRepo.create).toHaveBeenCalledWith(expect.objectContaining({
      status: "DEACTIVATED",
    }));
    expect(creanceRepo.create).toHaveBeenCalledWith(expect.objectContaining({
      accountId: "account-new",
      status: "PENDING",
      originalAmount: new Decimal(250),
      relanceStepIndex: 0,
      relanceStepUpdatedAt: null,
    }));
  });

  test("migration adds a database uniqueness guard for current creances", async () => {
    const queryRunner = { query: vi.fn().mockResolvedValue(undefined) };

    await new AddAccountLifecycleAndCurrentCreanceGuard1788300000000().up(
      queryRunner as never,
    );

    expect(queryRunner.query).toHaveBeenCalledWith(
      expect.stringContaining('CREATE UNIQUE INDEX "UQ_CREANCE_CURRENT_ACCOUNT"'),
    );
    expect(queryRunner.query).toHaveBeenCalledWith(
      expect.stringContaining("'ACTIVE_WITH_DEBTS'"),
    );
  });
});
