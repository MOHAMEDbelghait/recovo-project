import { describe, test, expect, vi, beforeEach } from "vitest";
import { Decimal } from "decimal.js";
import { In } from "typeorm";
import { CREANCE_STATUS, type CreanceStatus } from "../entities/Creance.js";
import {
  ACTIVE_CREANCE_STATUSES,
  TERMINAL_CREANCE_STATUSES,
  isActiveCreanceStatus,
  isTerminalCreanceStatus,
} from "../constants/creanceLifecycle.js";
import { AppDataSource } from "../config/data-source.js";
import { Creance } from "../entities/Creance.js";
import { Account } from "../entities/Account.js";
import { Client } from "../entities/Client.js";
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

describe("Créance lifecycle — active/terminal status classification", () => {
  describe("ACTIVE_CREANCE_STATUSES and TERMINAL_CREANCE_STATUSES cover every CREANCE_STATUS", () => {
    test("union of active + terminal equals the full CREANCE_STATUS array", () => {
      const combined = new Set([
        ...ACTIVE_CREANCE_STATUSES,
        ...TERMINAL_CREANCE_STATUSES,
      ]);
      for (const status of CREANCE_STATUS) {
        expect(combined.has(status)).toBe(true);
      }
      expect(combined.size).toBe(CREANCE_STATUS.length);
    });

    test("active and terminal do not overlap", () => {
      const activeSet = new Set(ACTIVE_CREANCE_STATUSES);
      for (const status of TERMINAL_CREANCE_STATUSES) {
        expect(activeSet.has(status)).toBe(false);
      }
    });

    test("no duplicates in either list", () => {
      expect(new Set(ACTIVE_CREANCE_STATUSES).size).toBe(ACTIVE_CREANCE_STATUSES.length);
      expect(new Set(TERMINAL_CREANCE_STATUSES).size).toBe(TERMINAL_CREANCE_STATUSES.length);
    });
  });

  describe("isActiveCreanceStatus / isTerminalCreanceStatus helpers", () => {
    test.each([
      ["PENDING", true],
      ["IN_PROGRESS", true],
      ["PROMISED", true],
      ["DISPUTED", true],
      ["LEGAL", true],
      ["PAID", false],
      ["UNRECOVERED", false],
      ["WRITTEN_OFF", false],
    ] as const)("isActiveCreanceStatus(%s) → %s", (status, expected) => {
      expect(isActiveCreanceStatus(status)).toBe(expected);
    });

    test.each([
      ["PAID", true],
      ["UNRECOVERED", true],
      ["WRITTEN_OFF", true],
      ["PENDING", false],
      ["IN_PROGRESS", false],
      ["PROMISED", false],
      ["DISPUTED", false],
      ["LEGAL", false],
    ] as const)("isTerminalCreanceStatus(%s) → %s", (status, expected) => {
      expect(isTerminalCreanceStatus(status)).toBe(expected);
    });

    test("every status is exclusively active or terminal, never both", () => {
      for (const status of CREANCE_STATUS) {
        const active = isActiveCreanceStatus(status);
        const terminal = isTerminalCreanceStatus(status);
        expect(active || terminal).toBe(true);
        expect(active && terminal).toBe(false);
      }
    });
  });

  describe("currently pinned classification (change is intentional, not accidental)", () => {
    test("active statuses are PENDING, IN_PROGRESS, PROMISED, DISPUTED, LEGAL", () => {
      expect([...ACTIVE_CREANCE_STATUSES]).toEqual([
        "PENDING",
        "IN_PROGRESS",
        "PROMISED",
        "DISPUTED",
        "LEGAL",
      ]);
    });

    test("terminal statuses are PAID, UNRECOVERED, WRITTEN_OFF", () => {
      expect([...TERMINAL_CREANCE_STATUSES]).toEqual([
        "PAID",
        "UNRECOVERED",
        "WRITTEN_OFF",
      ]);
    });
  });
});

describe("Créance lifecycle — one active créance per account", () => {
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

  describe("findActiveCreanceForAccount", () => {
    test("returns null when account has zero créances", async () => {
      const repo = createMockRepo();
      repo.find.mockResolvedValue([]);
      vi.mocked(AppDataSource.getRepository).mockReturnValue(
        repo as unknown as ReturnType<typeof AppDataSource.getRepository>,
      );

      const result = await CreancesService.findActiveCreanceForAccount(
        mockAccount().id,
      );
      expect(result).toBeNull();
    });

    test("returns null when account has only terminal créances", async () => {
      const repo = createMockRepo();
      // findOne with status IN active statuses returns null → no active créance
      repo.find.mockResolvedValue([]);
      vi.mocked(AppDataSource.getRepository).mockReturnValue(
        repo as unknown as ReturnType<typeof AppDataSource.getRepository>,
      );

      const result = await CreancesService.findActiveCreanceForAccount(
        mockAccount().id,
      );
      expect(result).toBeNull();
    });

    test("returns the active créance when one exists", async () => {
      const repo = createMockRepo();
      const activeCreance = mockCreance({ status: "IN_PROGRESS" });
      repo.find.mockResolvedValue([activeCreance]);
      vi.mocked(AppDataSource.getRepository).mockReturnValue(
        repo as unknown as ReturnType<typeof AppDataSource.getRepository>,
      );

      const result = await CreancesService.findActiveCreanceForAccount(
        mockAccount().id,
      );
      expect(result).toBeTruthy();
      expect(result!.status).toBe("IN_PROGRESS");
    });

    test("queries only for active statuses using In()", async () => {
      const repo = createMockRepo();
      repo.find.mockResolvedValue([]);
      vi.mocked(AppDataSource.getRepository).mockReturnValue(
        repo as unknown as ReturnType<typeof AppDataSource.getRepository>,
      );

      await CreancesService.findActiveCreanceForAccount(mockAccount().id);

      expect(repo.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            accountId: mockAccount().id,
            status: In([...ACTIVE_CREANCE_STATUSES]),
          }),
        }),
      );
    });

    test("accepts an optional EntityManager for transactional use", async () => {
      const txRepo = createMockRepo();
      txRepo.find.mockResolvedValue([]);
      const manager = { getRepository: vi.fn().mockReturnValue(txRepo) };

      await CreancesService.findActiveCreanceForAccount(
        mockAccount().id,
        manager as unknown as Parameters<typeof CreancesService.findActiveCreanceForAccount>[1],
      );

      expect(manager.getRepository).toHaveBeenCalledWith(Creance);
      expect(txRepo.find).toHaveBeenCalled();
    });
  });

  describe("guardOneActiveCreancePerAccount", () => {
    test("does not throw when account has zero active créances", async () => {
      const repo = createMockRepo();
      repo.find.mockResolvedValue([]);
      vi.mocked(AppDataSource.getRepository).mockReturnValue(
        repo as unknown as ReturnType<typeof AppDataSource.getRepository>,
      );

      await expect(
        CreancesService.guardOneActiveCreancePerAccount(mockAccount().id),
      ).resolves.toBeUndefined();
    });

    test("throws 409 when account already has an active créance", async () => {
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

    test("allows creation when all previous créances are terminal", async () => {
      const repo = createMockRepo();
      // No active créance found
      repo.find.mockResolvedValue([]);
      vi.mocked(AppDataSource.getRepository).mockReturnValue(
        repo as unknown as ReturnType<typeof AppDataSource.getRepository>,
      );

      await expect(
        CreancesService.guardOneActiveCreancePerAccount(mockAccount().id),
      ).resolves.toBeUndefined();
    });

    test.each(ACTIVE_CREANCE_STATUSES)(
      "blocks creation when existing créance has active status %s",
      async (activeStatus) => {
        const repo = createMockRepo();
        const activeCreance = mockCreance({ status: activeStatus as CreanceStatus });
        repo.find.mockResolvedValue([activeCreance]);
        vi.mocked(AppDataSource.getRepository).mockReturnValue(
          repo as unknown as ReturnType<typeof AppDataSource.getRepository>,
        );

        await expect(
          CreancesService.guardOneActiveCreancePerAccount(mockAccount().id),
        ).rejects.toThrow("already has an active créance");
      },
    );
  });

  describe("real-world lifecycle scenarios", () => {
    test("historical terminal créances can coexist with one active créance", async () => {
      // Scenario: Account has PAID + WRITTEN_OFF (terminal) and one IN_PROGRESS
      // The guard checks if there's an active one; with one active it blocks.
      const repo = createMockRepo();
      const activeCreance = mockCreance({ status: "IN_PROGRESS" });
      repo.find.mockResolvedValue([activeCreance]);
      vi.mocked(AppDataSource.getRepository).mockReturnValue(
        repo as unknown as ReturnType<typeof AppDataSource.getRepository>,
      );

      // Trying to create another → should fail
      await expect(
        CreancesService.guardOneActiveCreancePerAccount(mockAccount().id),
      ).rejects.toThrow("already has an active créance");
    });

    test("creating a new créance after previous one becomes terminal is allowed", async () => {
      const repo = createMockRepo();
      // All créances are now terminal → findActiveCreance returns null
      repo.find.mockResolvedValue([]);
      vi.mocked(AppDataSource.getRepository).mockReturnValue(
        repo as unknown as ReturnType<typeof AppDataSource.getRepository>,
      );

      await expect(
        CreancesService.guardOneActiveCreancePerAccount(mockAccount().id),
      ).resolves.toBeUndefined();
    });

    test("PAID → new PENDING lifecycle is valid", async () => {
      const repo = createMockRepo();
      // Previous créance is PAID (terminal) → no active found
      repo.find.mockResolvedValue([]);
      vi.mocked(AppDataSource.getRepository).mockReturnValue(
        repo as unknown as ReturnType<typeof AppDataSource.getRepository>,
      );

      await expect(
        CreancesService.guardOneActiveCreancePerAccount(mockAccount().id),
      ).resolves.toBeUndefined();
    });

    test("WRITTEN_OFF → new PENDING lifecycle is valid", async () => {
      const repo = createMockRepo();
      repo.find.mockResolvedValue([]);
      vi.mocked(AppDataSource.getRepository).mockReturnValue(
        repo as unknown as ReturnType<typeof AppDataSource.getRepository>,
      );

      await expect(
        CreancesService.guardOneActiveCreancePerAccount(mockAccount().id),
      ).resolves.toBeUndefined();
    });

    test("UNRECOVERED → new PENDING lifecycle is valid", async () => {
      const repo = createMockRepo();
      repo.find.mockResolvedValue([]);
      vi.mocked(AppDataSource.getRepository).mockReturnValue(
        repo as unknown as ReturnType<typeof AppDataSource.getRepository>,
      );

      await expect(
        CreancesService.guardOneActiveCreancePerAccount(mockAccount().id),
      ).resolves.toBeUndefined();
    });
  });
});
