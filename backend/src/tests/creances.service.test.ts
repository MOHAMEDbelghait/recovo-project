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
import { audit } from "../utils/auditLogger.js";

vi.mock("../config/data-source.js", () => ({
  AppDataSource: {
    getRepository: vi.fn(),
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
  creance.unpaidInvoiceCount = 1;
  creance.engagedAmount = new Decimal(0);
  creance.cardNum = null;
  creance.blacklistReason = null;
  creance.status = "PENDING";
  creance.writeOffReason = null;
  creance.writeOffAt = null;
  creance.lastSyncedAt = new Date();
  creance.relanceStepIndex = 0;
  creance.relanceStepUpdatedAt = null;
  creance.reference = null;
  creance.createdAt = new Date();
  creance.updatedAt = new Date();
  Object.assign(creance, overrides);
  return creance;
};

const superUser = {
  userId: "90000000-0000-0000-0000-000000000001",
  username: "superuser",
  role: UserRole.SUPER_USER,
};

describe("CreancesService — write-off behavior", () => {
  const createMockRepo = () => ({
    findOne: vi.fn(),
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

    await CreancesService.update(superUser, existing.id, dto);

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
    await CreancesService.update(superUser, existing.id, dto);

    const calls = vi.mocked(audit).mock.calls;
    const actions = calls.map((call) => call[0].action);
    expect(actions).toContain(AUDIT_ACTIONS.CREANCE_STATUS_CHANGED);
    expect(actions).toContain(AUDIT_ACTIONS.WRITE_OFF_APPLIED);

    const writeOffCall = calls.find((call) => call[0].action === AUDIT_ACTIONS.WRITE_OFF_APPLIED);
    expect(writeOffCall?.[0].payload).toMatchObject({ reason: "DECEASED" });
  });

  test("update away from WRITTEN_OFF leaves writeOffReason and writeOffAt in place", async () => {
    const repo = createMockRepo();
    const writtenOffAt = new Date("2026-01-01T00:00:00Z");
    const existing = mockCreance({
      status: "WRITTEN_OFF",
      writeOffReason: "NO_CONTACT_OR_FILES",
      writeOffAt: writtenOffAt,
    });
    const detailCreance = mockCreance({
      status: "IN_PROGRESS",
      writeOffReason: "NO_CONTACT_OR_FILES",
      writeOffAt: writtenOffAt,
    });

    repo.findOne
      .mockResolvedValueOnce(existing)
      .mockResolvedValueOnce(existing)
      .mockResolvedValueOnce(detailCreance)
      .mockResolvedValueOnce(detailCreance);
    repo.save.mockImplementation((c: Creance) => Promise.resolve(c));

    vi.mocked(AppDataSource.getRepository).mockReturnValue(repo as unknown as ReturnType<typeof AppDataSource.getRepository>);

    const dto: UpdateCreanceInput = { status: "IN_PROGRESS" };
    await CreancesService.update(superUser, existing.id, dto);

    expect(repo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "IN_PROGRESS",
        writeOffReason: "NO_CONTACT_OR_FILES",
        writeOffAt: writtenOffAt,
      }),
    );
  });
});
