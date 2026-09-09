import { describe, test, expect, vi, beforeEach } from "vitest";
import { Decimal } from "decimal.js";
import { AppDataSource } from "../config/data-source.js";
import { Account } from "../entities/Account.js";
import { Payment } from "../entities/Payment.js";
import { PaymentsService } from "../modules/payments/payments.service.js";

vi.mock("../config/data-source.js", () => ({
  AppDataSource: {
    getRepository: vi.fn(),
  },
}));

const mockPayment = (overrides: Partial<Payment> = {}): Payment => {
  const p = new Payment();
  p.id = "30000000-0000-0000-0000-000000000001";
  p.accountId = "10000000-0000-0000-0000-000000000001";
  p.amount = new Decimal("1500.00");
  p.paymentDate = new Date("2026-08-23T00:00:00.000Z");
  p.numSerie = "SER-001";
  p.codCaisse = "C01";
  p.numDoc = "00742";
  p.paymentMethod = "ESPECES";
  p.paymentImportId = "40000000-0000-0000-0000-000000000001";
  p.creanceId = null;
  p.importedAt = new Date("2026-08-24T10:00:00.000Z");
  p.createdAt = new Date("2026-08-24T10:00:00.000Z");
  Object.assign(p, overrides);
  return p;
};

const chainable = (result: unknown) => {
  const proxy: Record<string, unknown> = {
    select: vi.fn(() => proxy),
    where: vi.fn(() => proxy),
    getRawOne: vi.fn().mockResolvedValue(result),
  };
  return proxy;
};

describe("PaymentsService.listForAccount", () => {
  let accountRepo: { findOne: ReturnType<typeof vi.fn> };
  let paymentRepo: {
    findAndCount: ReturnType<typeof vi.fn>;
    createQueryBuilder: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    accountRepo = { findOne: vi.fn() };
    paymentRepo = {
      findAndCount: vi.fn(),
      createQueryBuilder: vi.fn(() => chainable({ sum: "0.00" })),
    };
    vi.mocked(AppDataSource.getRepository).mockImplementation((entity: unknown) => {
      if (entity === Account) return accountRepo;
      if (entity === Payment) return paymentRepo;
      return {} as never;
    });
  });

  test("account payment history returns all legitimate payments", async () => {
    accountRepo.findOne.mockResolvedValue({ id: "acc-1" });
    const payments = [
      mockPayment({ id: "p1", amount: new Decimal("1000.00") }),
      mockPayment({ id: "p2", amount: new Decimal("2000.00") }),
      mockPayment({ id: "p3", amount: new Decimal("3000.00") }),
    ];
    paymentRepo.findAndCount.mockResolvedValue([payments, 3]);

    const result = await PaymentsService.listForAccount("acc-1", { page: 1, limit: 20 });

    expect(result.items).toHaveLength(3);
    expect(result.pagination.total).toBe(3);
    expect(result.items[0]!.id).toBe("p1");
    expect(result.items[0]!.amount).toBe("1000.00");
    expect(result.items[1]!.amount).toBe("2000.00");
    expect(result.items[2]!.amount).toBe("3000.00");
  });

  test("payment history is paginated", async () => {
    accountRepo.findOne.mockResolvedValue({ id: "acc-1" });
    paymentRepo.findAndCount.mockResolvedValue([[], 0]);

    const result = await PaymentsService.listForAccount("acc-1", { page: 2, limit: 10 });

    expect(result.pagination.page).toBe(2);
    expect(result.pagination.limit).toBe(10);
    expect(result.pagination.total).toBe(0);
    expect(result.pagination.totalPages).toBe(0);
    // findAndCount was called with the right skip/take
    expect(paymentRepo.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 10,
        take: 10,
      }),
    );
  });

  test("payment history is ordered by paymentDate DESC then createdAt DESC", async () => {
    accountRepo.findOne.mockResolvedValue({ id: "acc-1" });
    paymentRepo.findAndCount.mockResolvedValue([[], 0]);

    await PaymentsService.listForAccount("acc-1", { page: 1, limit: 20 });

    expect(paymentRepo.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({
        order: { paymentDate: "DESC", createdAt: "DESC" },
      }),
    );
  });

  test("nonexistent account returns 404", async () => {
    accountRepo.findOne.mockResolvedValue(null);

    await expect(PaymentsService.listForAccount("no-such-account", 1, 20))
      .rejects.toThrow("Account not found");
  });

  test("payment list items serialize amount as fixed-point string", async () => {
    accountRepo.findOne.mockResolvedValue({ id: "acc-1" });
    paymentRepo.findAndCount.mockResolvedValue([
      [mockPayment({ amount: new Decimal("1234.56") })],
      1,
    ]);

    const result = await PaymentsService.listForAccount("acc-1", { page: 1, limit: 20 });

    expect(result.items[0]!.amount).toBe("1234.56");
    expect(typeof result.items[0]!.amount).toBe("string");
  });

  test("payment list items expose the persisted creanceId snapshot", async () => {
    accountRepo.findOne.mockResolvedValue({ id: "acc-1" });
    paymentRepo.findAndCount.mockResolvedValue([
      [mockPayment({ creanceId: "50000000-0000-0000-0000-000000000001" })],
      1,
    ]);

    const result = await PaymentsService.listForAccount("acc-1", { page: 1, limit: 20 });

    expect(result.items[0]!.creanceId).toBe("50000000-0000-0000-0000-000000000001");
  });

  test("payment list items expose null creanceId when no active creance existed", async () => {
    accountRepo.findOne.mockResolvedValue({ id: "acc-1" });
    paymentRepo.findAndCount.mockResolvedValue([
      [mockPayment({ creanceId: null })],
      1,
    ]);

    const result = await PaymentsService.listForAccount("acc-1", { page: 1, limit: 20 });

    expect(result.items[0]!.creanceId).toBeNull();
  });

  test("multiple payments from different creances return different creanceIds", async () => {
    accountRepo.findOne.mockResolvedValue({ id: "acc-1" });
    const payments = [
      mockPayment({
        id: "p1",
        creanceId: "50000000-0000-0000-0000-000000000001",
      }),
      mockPayment({
        id: "p2",
        creanceId: "60000000-0000-0000-0000-000000000001",
      }),
      mockPayment({ id: "p3", creanceId: null }),
    ];
    paymentRepo.findAndCount.mockResolvedValue([payments, 3]);

    const result = await PaymentsService.listForAccount("acc-1", { page: 1, limit: 20 });

    expect(result.items[0]!.creanceId).toBe("50000000-0000-0000-0000-000000000001");
    expect(result.items[1]!.creanceId).toBe("60000000-0000-0000-0000-000000000001");
    expect(result.items[2]!.creanceId).toBeNull();
  });

  test("payment history does not recompute or change the persisted creanceId", async () => {
    accountRepo.findOne.mockResolvedValue({ id: "acc-1" });
    paymentRepo.findAndCount.mockResolvedValue([
      [mockPayment({ creanceId: "50000000-0000-0000-0000-000000000001" })],
      1,
    ]);

    const result = await PaymentsService.listForAccount("acc-1", { page: 1, limit: 20 });

    // The service should not query Creance or otherwise derive a new value;
    // it simply passes through the persisted Payment.creanceId.
    expect(result.items[0]!.creanceId).toBe("50000000-0000-0000-0000-000000000001");
  });
});

describe("PaymentsService.confirmedTotalForAccount", () => {
  let accountRepo: { findOne: ReturnType<typeof vi.fn> };
  let paymentRepo: {
    findAndCount: ReturnType<typeof vi.fn>;
    createQueryBuilder: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    accountRepo = { findOne: vi.fn() };
    paymentRepo = {
      findAndCount: vi.fn(),
      createQueryBuilder: vi.fn(),
    };
    vi.mocked(AppDataSource.getRepository).mockImplementation((entity: unknown) => {
      if (entity === Account) return accountRepo;
      if (entity === Payment) return paymentRepo;
      return {} as never;
    });
  });

  test("confirmed payment total equals SUM(Payment.amount)", async () => {
    paymentRepo.createQueryBuilder.mockReturnValue(
      chainable({ sum: "4500.00" }),
    );

    const total = await PaymentsService.confirmedTotalForAccount("acc-1");

    expect(total).toBe("4500.00");
  });

  test("confirmed payment total is 0.00 when account has no payments", async () => {
    paymentRepo.createQueryBuilder.mockReturnValue(
      chainable({ sum: null }),
    );

    const total = await PaymentsService.confirmedTotalForAccount("acc-1");

    expect(total).toBe("0.00");
  });

  test("confirmed payment total is returned as a fixed-point string", async () => {
    paymentRepo.createQueryBuilder.mockReturnValue(
      chainable({ sum: "1234.5" }),
    );

    const total = await PaymentsService.confirmedTotalForAccount("acc-1");

    expect(total).toBe("1234.50");
    expect(typeof total).toBe("string");
  });

  test("confirmed payment total uses a SUM query, not a mutable stored field", async () => {
    paymentRepo.createQueryBuilder.mockReturnValue(
      chainable({ sum: "100.00" }),
    );

    await PaymentsService.confirmedTotalForAccount("acc-1");

    // The query builder was used — the total is DERIVED at query time, not
    // read from a mutable `totalPaid` column on Account.
    expect(paymentRepo.createQueryBuilder).toHaveBeenCalledTimes(1);
    const qb = paymentRepo.createQueryBuilder.mock.results[0]!.value;
    expect(qb.select).toHaveBeenCalledWith(
      "COALESCE(SUM(payment.amount), 0)",
      "sum",
    );
    expect(qb.where).toHaveBeenCalledWith(
      "payment.accountId = :accountId",
      { accountId: "acc-1" },
    );
  });
});
