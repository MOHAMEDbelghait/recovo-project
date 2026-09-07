import type { Response } from "express";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { AppDataSource } from "../config/data-source.js";
import { Account } from "../entities/Account.js";
import { Creance } from "../entities/Creance.js";
import { UserRole } from "../entities/User.js";
import type { AuthRequest } from "../middlewares/auth.middleware.js";
import { updateStatus } from "../modules/accounts/accounts.controller.js";
import { AccountsService } from "../modules/accounts/accounts.service.js";
import {
  AccountIdParamsSchema,
  UpdateAccountStatusSchema,
} from "../modules/accounts/accounts.types.js";
import { audit } from "../utils/auditLogger.js";

vi.mock("../config/data-source.js", () => ({
  AppDataSource: {
    getRepository: vi.fn(),
  },
}));

vi.mock("../utils/auditLogger.js", () => ({
  audit: vi.fn().mockResolvedValue(undefined),
}));

const accountId = "a2c1b3d4-e5f6-4890-abcd-ef1234567890";
const admin = {
  userId: "90000000-0000-4000-8000-000000000001",
  username: "admin",
  role: UserRole.ADMIN,
};
const assignedUser = {
  userId: "10000000-0000-4000-8000-000000000001",
  username: "collector",
  role: UserRole.USER,
};

const makeAccount = () => Object.assign(new Account(), {
  id: accountId,
  clientId: "74e9bf9e-06f1-40c9-b95b-7a2ecd3dc3d0",
  custcode: "1.10025478",
  status: "ACTIVE" as const,
  createdAt: new Date("2026-09-07T10:00:00.000Z"),
  updatedAt: new Date("2026-09-07T10:00:00.000Z"),
});

describe("PATCH /api/accounts/:id/status", () => {
  let accountRepo: {
    findOne: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let creanceRepo: {
    findOne: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    accountRepo = {
      findOne: vi.fn().mockResolvedValue(makeAccount()),
      save: vi.fn((account: Account) => Promise.resolve(account)),
    };
    creanceRepo = {
      findOne: vi.fn().mockResolvedValue({ id: "80e93bab-c110-4e3b-ac18-ad2b499f38bf" }),
    };
    vi.mocked(AppDataSource.getRepository).mockImplementation((entity: unknown) => {
      if (entity === Account) return accountRepo as never;
      if (entity === Creance) return creanceRepo as never;
      return {} as never;
    });
  });

  test("valid update to ACTIVE_WITH_DEBTS returns 200", async () => {
    const request = {
      user: admin,
      params: { id: accountId },
      body: { status: "ACTIVE_WITH_DEBTS" },
    } as unknown as AuthRequest;
    const json = vi.fn();
    const status = vi.fn(() => ({ json }));

    await updateStatus(request, { status } as unknown as Response);

    expect(status).toHaveBeenCalledWith(200);
    expect(json).toHaveBeenCalledWith({
      success: true,
      data: expect.objectContaining({ id: accountId, status: "ACTIVE_WITH_DEBTS" }),
    });
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({
      action: "ACCOUNT_STATUS_CHANGED",
      entity: "ACCOUNT",
      entityId: accountId,
    }));
  });

  test("invalid UUID is rejected", () => {
    const result = AccountIdParamsSchema.safeParse({ id: "not-a-uuid" });
    expect(result.success).toBe(false);
  });

  test("invalid status is rejected", () => {
    const result = UpdateAccountStatusSchema.safeParse({ status: "INVALID_STATUS" });
    expect(result.success).toBe(false);
  });

  test("unassigned USER receives 403", async () => {
    creanceRepo.findOne.mockResolvedValue(null);

    await expect(
      AccountsService.updateStatus(assignedUser, accountId, { status: "ACTIVE_WITH_DEBTS" }),
    ).rejects.toMatchObject({ statusCode: 403 });

    expect(accountRepo.save).not.toHaveBeenCalled();
  });

  test("assigned USER can update the account status", async () => {
    const result = await AccountsService.updateStatus(
      assignedUser,
      accountId,
      { status: "ACTIVE_WITH_DEBTS" },
    );

    expect(result.status).toBe("ACTIVE_WITH_DEBTS");
    expect(creanceRepo.findOne).toHaveBeenCalledWith({
      where: { accountId, assignedUserId: assignedUser.userId },
      select: { id: true },
    });
  });
});
