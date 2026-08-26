import { vi, describe, test, expect } from "vitest";
import { UserRole } from "../entities/User.js";

// AccountsService.getById hits the DB; the DataSource mock returns an existing
// account with no créances so this test pins open detail visibility without a
// real Oracle connection.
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

describe("Accounts module — GET /api/accounts/:id open visibility", () => {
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

  const anotherAdmin = {
    userId: "22222222-2222-2222-2222-222222222222",
    username: "another_admin",
    role: UserRole.ADMIN,
  };

  test("USER with no assigned créance can fetch the account", async () => {
    const result = await AccountsService.getById(userWithNoAssignment, "acc-1");
    expect(result.id).toBe("acc-1");
    expect(result.creances).toEqual([]);
    expect(result.creanceCount).toBe(0);
    expect(result.status).toBe(null);
  });

  test("ADMIN can fetch the account even with 0 assigned créances", async () => {
    const result = await AccountsService.getById(admin, "acc-1");
    expect(result.id).toBe("acc-1");
    expect(result.creances).toEqual([]);
    expect(result.creanceCount).toBe(0);
    // Rollup of an empty list is null (defensive — doesn't occur by construction).
    expect(result.status).toBe(null);
  });

  test("Another ADMIN can fetch the account even with 0 assigned créances", async () => {
    const result = await AccountsService.getById(anotherAdmin, "acc-1");
    expect(result.id).toBe("acc-1");
  });
});
