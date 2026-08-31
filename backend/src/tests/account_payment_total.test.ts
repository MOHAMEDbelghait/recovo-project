import { describe, test, expect, vi, beforeEach } from "vitest";
import { Decimal } from "decimal.js";
import { AppDataSource } from "../config/data-source.js";
import { Account } from "../entities/Account.js";
import { Creance } from "../entities/Creance.js";
import { Payment } from "../entities/Payment.js";
import { AccountsService } from "../modules/accounts/accounts.service.js";

vi.mock("../config/data-source.js", () => ({
  AppDataSource: {
    getRepository: vi.fn(),
  },
}));

const chainable = (one: unknown, many?: unknown[]) => {
  const proxy: Record<string, unknown> = {
    select: vi.fn(() => proxy),
    addSelect: vi.fn(() => proxy),
    where: vi.fn(() => proxy),
    groupBy: vi.fn(() => proxy),
    getRawOne: vi.fn().mockResolvedValue(one),
    getRawMany: vi.fn().mockResolvedValue(
      many ?? [
        {
          creanceId: "creance-1",
          total: (one as { sum?: string | null } | undefined)?.sum ?? null,
        },
      ],
    ),
  };
  return proxy;
};

describe("Account detail — confirmedPaymentTotal vs billing-inferred paidAmount", () => {
  let accountRepo: { findOne: ReturnType<typeof vi.fn> };
  let creanceRepo: { find: ReturnType<typeof vi.fn> };
  let paymentRepo: { createQueryBuilder: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    vi.clearAllMocks();
    accountRepo = { findOne: vi.fn() };
    creanceRepo = { find: vi.fn() };
    paymentRepo = { createQueryBuilder: vi.fn() };
    vi.mocked(AppDataSource.getRepository).mockImplementation((entity: unknown) => {
      if (entity === Account) return accountRepo;
      if (entity === Creance) return creanceRepo;
      if (entity === Payment) return paymentRepo;
      return {} as never;
    });
  });

  test("confirmedPaymentTotal (SUM of payments) is distinct from billing-inferred paidAmount (originalAmount - amount)", async () => {
    // Creance: originalAmount = 50000, amount (current outstanding) = 30000
    // → billing-inferred paidAmount = 50000 - 30000 = 20000
    // Payment ledger: two payments of 10000 + 5000 = 15000
    // The two totals DIFFER (20000 vs 15000) and are NOT reconciled.
    accountRepo.findOne.mockResolvedValue({
      id: "acc-1",
      custcode: "CUST001",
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
        type: "INDIVIDUAL",
        lastName: "Benali",
        firstName: "Karim",
        organizationName: null,
        contactName: null,
        nameField1: null,
        nameField2: null,
      },
    });
    creanceRepo.find.mockResolvedValue([
      {
        id: "creance-1",
        amount: new Decimal("30000.00"),
        originalAmount: new Decimal("50000.00"),
        unpaidInvoiceCount: 3,
        engagedAmount: new Decimal("0.00"),
        cardNum: null,
        blacklistReason: null,
        status: "IN_PROGRESS",
        assignedUserId: null,
        lastSyncedAt: new Date(),
        createdAt: new Date(),
      },
    ]);
    paymentRepo.createQueryBuilder.mockReturnValue(
      chainable({ sum: "15000.00" }),
    );

    const result = await AccountsService.getById(
      { userId: "u1", username: "admin", role: "ADMIN" },
      "acc-1",
    );

    // confirmedPaymentTotal = SUM(Payment.amount) = 15000.00
    expect(result.confirmedPaymentTotal).toBe("15000.00");
    // For the active créance, paidAmount is payment-ledger based (15000.00).
    expect(result.creances[0]!.paidAmount).toBe("15000.00");
    expect(result.creances[0]!.remainingAmount).toBe("35000.00");
    // On this account the active créance's paidAmount equals the account total.
    expect(result.confirmedPaymentTotal).toBe(result.creances[0]!.paidAmount);
  });

  test("confirmedPaymentTotal and paidAmount are 0.00 when no payments exist", async () => {
    accountRepo.findOne.mockResolvedValue({
      id: "acc-1",
      custcode: "CUST001",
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
        type: "INDIVIDUAL",
        lastName: "Benali",
        firstName: "Karim",
        organizationName: null,
        contactName: null,
        nameField1: null,
        nameField2: null,
      },
    });
    creanceRepo.find.mockResolvedValue([
      {
        id: "creance-1",
        amount: new Decimal("30000.00"),
        originalAmount: new Decimal("50000.00"),
        unpaidInvoiceCount: 3,
        engagedAmount: new Decimal("0.00"),
        cardNum: null,
        blacklistReason: null,
        status: "IN_PROGRESS",
        assignedUserId: null,
        lastSyncedAt: new Date(),
        createdAt: new Date(),
      },
    ]);
    paymentRepo.createQueryBuilder.mockReturnValue(chainable({ sum: null }));

    const result = await AccountsService.getById(
      { userId: "u1", username: "admin", role: "ADMIN" },
      "acc-1",
    );

    expect(result.confirmedPaymentTotal).toBe("0.00");
    expect(result.creances[0]!.paidAmount).toBe("0.00");
    expect(result.creances[0]!.remainingAmount).toBe("50000.00");
  });

  test("existing billing amount calculations remain unchanged — computedTotal is still SUM of creance amounts", async () => {
    accountRepo.findOne.mockResolvedValue({
      id: "acc-1",
      custcode: "CUST001",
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
        type: "INDIVIDUAL",
        lastName: "Benali",
        firstName: "Karim",
        organizationName: null,
        contactName: null,
        nameField1: null,
        nameField2: null,
      },
    });
    creanceRepo.find.mockResolvedValue([
      {
        id: "c1",
        amount: new Decimal("30000.00"),
        originalAmount: new Decimal("50000.00"),
        unpaidInvoiceCount: 3,
        engagedAmount: new Decimal("0.00"),
        cardNum: null,
        blacklistReason: null,
        status: "IN_PROGRESS",
        assignedUserId: null,
        lastSyncedAt: new Date(),
        createdAt: new Date(),
      },
      {
        id: "c2",
        amount: new Decimal("10000.00"),
        originalAmount: new Decimal("10000.00"),
        unpaidInvoiceCount: 1,
        engagedAmount: new Decimal("0.00"),
        cardNum: null,
        blacklistReason: null,
        status: "PENDING",
        assignedUserId: null,
        lastSyncedAt: new Date(),
        createdAt: new Date(),
      },
    ]);
    paymentRepo.createQueryBuilder.mockReturnValue(chainable({ sum: "5000.00" }));

    const result = await AccountsService.getById(
      { userId: "u1", username: "admin", role: "ADMIN" },
      "acc-1",
    );

    // computedTotal = SUM(creance.amount) = 30000 + 10000 = 40000
    // This is unchanged by the new confirmedPaymentTotal field.
    expect(result.computedTotal).toBe("40000.00");
    expect(result.creanceCount).toBe(2);
    // confirmedPaymentTotal is a SEPARATE value from a SEPARATE source.
    expect(result.confirmedPaymentTotal).toBe("5000.00");
  });
});
