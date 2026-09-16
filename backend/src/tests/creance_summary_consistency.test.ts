import { vi, describe, test, expect } from "vitest";
import { Decimal } from "decimal.js";
import { AppDataSource } from "../config/data-source.js";
import { Account } from "../entities/Account.js";
import { Client } from "../entities/Client.js";
import { Creance } from "../entities/Creance.js";
import { Payment } from "../entities/Payment.js";
import { UserRole } from "../entities/User.js";
import { RecoveryProcessVersion } from "../entities/RecoveryProcessVersion.js";
import { AccountsService } from "../modules/accounts/accounts.service.js";
import { ClientsService } from "../modules/clients/clients.service.js";
import { DEFAULT_RECOVERY_VERSION_ORDER } from "../constants/defaultRecoveryProcess.js";

const makeVersion = (id: string, name: string) =>
  Object.assign(new RecoveryProcessVersion(), {
    id,
    versionNumber: 1,
    recoveryProcess: { id: "process-" + id, name },
  });

const defaultVersionId = DEFAULT_RECOVERY_VERSION_ORDER[1];
const defaultVersion = makeVersion(defaultVersionId, "Track B");

vi.mock("../config/data-source.js", () => ({
  AppDataSource: {
    getRepository: vi.fn(),
  },
}));

const chainable = (result: unknown) => {
  const proxy: Record<string, unknown> = {
    select: vi.fn(() => proxy),
    where: vi.fn(() => proxy),
    getRawOne: vi.fn().mockResolvedValue(result),
  };
  return proxy;
};

const creanceDate = new Date("2026-08-01T10:00:00.000Z");
const lastSyncedAt = new Date("2026-08-10T10:00:00.000Z");

const makeCreance = (overrides: Partial<Creance> = {}): Creance => {
  const c = new Creance();
  c.id = "10000000-0000-0000-0000-000000000001";
  c.accountId = "20000000-0000-0000-0000-000000000001";
  c.amount = new Decimal("5000.00");
  c.originalAmount = new Decimal("5000.00");
  c.unpaidInvoiceCount = 1;
  c.engagedAmount = new Decimal("0.00");
  c.cardNum = null;
  c.reference = null;
  c.blacklistReason = null;
  c.status = "PENDING";
  c.recoveryProcessVersionId = DEFAULT_RECOVERY_VERSION_ORDER[1];
  c.relanceStepIndex = 2;
  c.assignedUserId = null;
  c.lastSyncedAt = lastSyncedAt;
  c.createdAt = creanceDate;
  Object.assign(c, overrides);
  return c;
};

describe("CreanceSummary consistency across Account and Client detail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("Account Detail returns createdAt in each CreanceSummary", async () => {
    const account = new Account();
    account.id = "20000000-0000-0000-0000-000000000001";
    account.custcode = "CUST-001";
    account.clientId = "30000000-0000-0000-0000-000000000001";
    account.commercialCode = null;
    account.csGroup = null;
    account.accountActiveDate = null;
    account.totalFactureRaw = null;
    account.totalFactureDp = null;
    account.totalFactureCo = null;
    account.paidInvoiceCount = null;
    account.totalGcRaw = null;
    account.createdAt = new Date();
    account.updatedAt = new Date();

    const client = new Client();
    client.id = "30000000-0000-0000-0000-000000000001";
    client.type = "ORGANIZATION";
    client.organizationName = "SARL EXAMPLE";
    client.lastName = null;
    client.firstName = null;
    client.contactName = null;
    client.nameField1 = null;
    client.nameField2 = null;
    client.registryNumber = null;
    client.wilaya = null;
    client.address = null;
    client.createdAt = new Date();
    client.updatedAt = new Date();

    const creance = makeCreance();
    creance.account = account;

    vi.mocked(AppDataSource.getRepository).mockImplementation((entity: unknown) => {
      if (entity === Account) {
        return {
          findOne: vi.fn().mockResolvedValue({ ...account, client }),
          find: vi.fn(),
        } as unknown as ReturnType<typeof AppDataSource.getRepository>;
      }
      if (entity === Creance) {
        return {
          find: vi.fn().mockResolvedValue([creance]),
        } as unknown as ReturnType<typeof AppDataSource.getRepository>;
      }
      if (entity === Payment) {
        return {
          createQueryBuilder: vi.fn(() => chainable({ sum: "0.00" })),
        } as unknown as ReturnType<typeof AppDataSource.getRepository>;
      }
      if (entity === RecoveryProcessVersion) {
        return {
          find: vi.fn().mockResolvedValue([defaultVersion]),
        } as unknown as ReturnType<typeof AppDataSource.getRepository>;
      }
      return {} as never;
    });

    const result = await AccountsService.getById(
      { userId: "admin-id", username: "admin", role: UserRole.ADMIN },
      account.id,
    );

    expect(result.creances).toHaveLength(1);
    const summary = result.creances[0]!;
    expect(summary.createdAt).toEqual(creanceDate);
    expect(summary.relanceTrackId).toBeNull();
    expect(summary.relanceStepIndex).toBe(2);
    expect(summary.recoveryProcess).toEqual({
      id: defaultVersion.recoveryProcess.id,
      name: "Track B",
      versionId: defaultVersion.id,
      versionNumber: 1,
    });
  });

  test("Client Detail returns createdAt in each CreanceSummary", async () => {
    const account = new Account();
    account.id = "20000000-0000-0000-0000-000000000001";
    account.custcode = "CUST-001";
    account.clientId = "30000000-0000-0000-0000-000000000001";

    const client = new Client();
    client.id = "30000000-0000-0000-0000-000000000001";
    client.type = "ORGANIZATION";
    client.organizationName = "SARL EXAMPLE";
    client.lastName = null;
    client.firstName = null;
    client.contactName = null;
    client.nameField1 = null;
    client.nameField2 = null;
    client.registryNumber = null;
    client.wilaya = null;
    client.address = null;
    client.createdAt = new Date();
    client.updatedAt = new Date();

    const creance = makeCreance();
    creance.account = account;

    vi.mocked(AppDataSource.getRepository).mockImplementation((entity: unknown) => {
      if (entity === Client) {
        return {
          findOne: vi.fn().mockResolvedValue(client),
        } as unknown as ReturnType<typeof AppDataSource.getRepository>;
      }
      if (entity === Account) {
        return {
          find: vi.fn().mockResolvedValue([account]),
        } as unknown as ReturnType<typeof AppDataSource.getRepository>;
      }
      if (entity === Creance) {
        return {
          find: vi.fn().mockResolvedValue([creance]),
        } as unknown as ReturnType<typeof AppDataSource.getRepository>;
      }
      if (entity === Payment) {
        return {
          createQueryBuilder: vi.fn(() => chainable({ sum: "0.00" })),
        } as unknown as ReturnType<typeof AppDataSource.getRepository>;
      }
      if (entity === RecoveryProcessVersion) {
        return {
          find: vi.fn().mockResolvedValue([defaultVersion]),
        } as unknown as ReturnType<typeof AppDataSource.getRepository>;
      }
      return {} as never;
    });

    const result = await ClientsService.getById(
      { userId: "admin-id", username: "admin", role: UserRole.ADMIN },
      client.id,
    );

    expect(result.creances).toHaveLength(1);
    const summary = result.creances[0]!;
    expect(summary.createdAt).toEqual(creanceDate);
  });

  test("Account Detail CreanceSummary adds only its relance position fields", async () => {
    const account = new Account();
    account.id = "20000000-0000-0000-0000-000000000001";
    account.custcode = "CUST-001";
    account.clientId = "30000000-0000-0000-0000-000000000001";
    account.commercialCode = null;
    account.csGroup = null;
    account.accountActiveDate = null;
    account.totalFactureRaw = null;
    account.totalFactureDp = null;
    account.totalFactureCo = null;
    account.paidInvoiceCount = null;
    account.totalGcRaw = null;
    account.createdAt = new Date();
    account.updatedAt = new Date();

    const client = new Client();
    client.id = "30000000-0000-0000-0000-000000000001";
    client.type = "ORGANIZATION";
    client.organizationName = "SARL EXAMPLE";
    client.lastName = null;
    client.firstName = null;
    client.contactName = null;
    client.nameField1 = null;
    client.nameField2 = null;
    client.registryNumber = null;
    client.wilaya = null;
    client.address = null;
    client.createdAt = new Date();
    client.updatedAt = new Date();

    const creance = makeCreance();
    const accountCreance = makeCreance({
      id: "10000000-0000-0000-0000-000000000002",
    });
    creance.account = account;
    accountCreance.account = { ...account, client } as Account;

    vi.mocked(AppDataSource.getRepository).mockImplementation((entity: unknown) => {
      if (entity === Account) {
        return {
          findOne: vi.fn().mockResolvedValue({ ...account, client }),
          find: vi.fn().mockResolvedValue([account]),
        } as unknown as ReturnType<typeof AppDataSource.getRepository>;
      }
      if (entity === Client) {
        return {
          findOne: vi.fn().mockResolvedValue(client),
        } as unknown as ReturnType<typeof AppDataSource.getRepository>;
      }
      if (entity === Creance) {
        return {
          find: vi.fn().mockResolvedValue([creance, accountCreance]),
        } as unknown as ReturnType<typeof AppDataSource.getRepository>;
      }
      if (entity === Payment) {
        return {
          createQueryBuilder: vi.fn(() => chainable({ sum: "0.00" })),
        } as unknown as ReturnType<typeof AppDataSource.getRepository>;
      }
      if (entity === RecoveryProcessVersion) {
        return {
          find: vi.fn().mockResolvedValue([defaultVersion]),
        } as unknown as ReturnType<typeof AppDataSource.getRepository>;
      }
      return {} as never;
    });

    const accountResult = await AccountsService.getById(
      { userId: "admin-id", username: "admin", role: UserRole.ADMIN },
      account.id,
    );

    const clientResult = await ClientsService.getById(
      { userId: "admin-id", username: "admin", role: UserRole.ADMIN },
      client.id,
    );

    expect(accountResult.creances).toHaveLength(2);
    expect(clientResult.creances).toHaveLength(2);

    const accountKeys = Object.keys(accountResult.creances[0]!).sort();
    const clientKeys = Object.keys(clientResult.creances[0]!).sort();

    expect(accountKeys.filter((key) => key !== "relanceTrackId" && key !== "relanceStepIndex" && key !== "recoveryProcessVersionId")).toEqual(clientKeys);
    expect(accountResult.creances[0]).toMatchObject({ relanceTrackId: null, relanceStepIndex: 2 });
  });
});
