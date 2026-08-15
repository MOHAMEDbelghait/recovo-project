import { vi, describe, test, expect } from "vitest";
import { UserRole } from "../entities/User.js";
import { shouldBypassAssignmentScope } from "../utils/queryScoping.js";

// AccountsService.getById hits the DB; we mock the DataSource so the test
// exercises the scoping decision logic (which throws AppError 404 when a USER
// has no assigned créance on the account) without needing a real Oracle
// connection. The mock returns empty creance lists, so a USER always lands on
// the "no assigned créance → 404" branch — which is the scoping guarantee we
// want to pin.
vi.mock("../config/data-source.js", () => ({
  AppDataSource: {
    getRepository: vi.fn(() => ({
      findOne: vi.fn().mockResolvedValue({
        id: "acc-1",
        custcode: "CUST-001",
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
          type: "ORGANIZATION",
          organizationName: "SARL EXAMPLE",
          lastName: null,
          firstName: null,
          contactName: null,
          nameField1: null,
          nameField2: null,
        },
      }),
      find: vi.fn().mockResolvedValue([]),
    })),
  },
}));

import { AccountsService } from "../modules/accounts/accounts.service.js";
import { AppError } from "../utils/AppError.js";

describe("Accounts module — GET /api/accounts/:id scoping (404, not 403)", () => {
  const userWithNoAssignment = {
    userId: "00000000-0000-0000-0000-000000000001",
    username: "collector_unassigned",
    role: UserRole.USER,
  };

  const admin = {
    userId: "11111111-1111-1111-1111-111111111111",
    username: "admin",
    role: UserRole.ADMIN,
  };

  const superUser = {
    userId: "22222222-2222-2222-2222-222222222222",
    username: "super_user",
    role: UserRole.SUPER_USER,
  };

  test("USER with no assigned créance on the account gets 404, not 403", async () => {
    expect.assertions(2);
    try {
      await AccountsService.getById(userWithNoAssignment, "acc-1");
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).statusCode).toBe(404);
    }
  });

  test("ADMIN bypasses assignment scope — returns the account even with 0 assigned créances", async () => {
    const result = await AccountsService.getById(admin, "acc-1");
    expect(result.id).toBe("acc-1");
    expect(result.creances).toEqual([]);
    expect(result.creanceCount).toBe(0);
    // Rollup of an empty list is null (defensive — doesn't occur by construction).
    expect(result.status).toBe(null);
  });

  test("SUPER_USER bypasses assignment scope — returns the account even with 0 assigned créances", async () => {
    const result = await AccountsService.getById(superUser, "acc-1");
    expect(result.id).toBe("acc-1");
  });

  test("shouldBypassAssignmentScope is the gate the service relies on (parity with clients/creances)", () => {
    expect(shouldBypassAssignmentScope(UserRole.USER)).toBe(false);
    expect(shouldBypassAssignmentScope(UserRole.ADMIN)).toBe(true);
    expect(shouldBypassAssignmentScope(UserRole.SUPER_USER)).toBe(true);
  });
});
