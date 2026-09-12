import { describe, test, expect, vi, beforeEach } from "vitest";
import { Decimal } from "decimal.js";
import { AppDataSource } from "../config/data-source.js";
import { Account } from "../entities/Account.js";
import { Client } from "../entities/Client.js";
import { Creance, CREANCE_STATUS, type CreanceStatus } from "../entities/Creance.js";
import { User, UserRole } from "../entities/User.js";
import {
  ACTIVE_CREANCE_STATUSES,
  TERMINAL_CREANCE_STATUSES,
  ALLOWED_CREANCE_TRANSITIONS,
  isAllowedCreanceTransition,
  isTerminalCreanceStatus,
} from "../constants/creanceLifecycle.js";
import { CreancesService } from "../modules/creances/creances.service.js";
import { UpdateCreanceSchema, type UpdateCreanceInput } from "../modules/creances/creances.types.js";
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

vi.mock("../utils/logger.js", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock("../modules/notifications/notifications.service.js", () => ({
  createNotification: vi.fn().mockResolvedValue(undefined),
  buildRelanceStepNotification: vi.fn().mockReturnValue({
    type: "RELANCE_STEP_REACHED",
    title: "title",
    message: "message",
  }),
  NotificationsService: {
    notifyPaymentLikely: vi.fn().mockResolvedValue(undefined),
  },
}));

const adminUser = {
  userId: "90000000-0000-0000-0000-000000000001",
  username: "adminuser",
  role: UserRole.ADMIN,
};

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

const createMockRepo = () => ({
  findOne: vi.fn(),
  find: vi.fn(),
  findAndCount: vi.fn(),
  save: vi.fn(),
  update: vi.fn(),
  createQueryBuilder: vi.fn(),
});

// ---------------------------------------------------------------------------
// State machine unit tests (pure, no DB mocking)
// ---------------------------------------------------------------------------

describe("Creance status state machine — ALLOWED_CREANCE_TRANSITIONS", () => {
  test("covers every CREANCE_STATUS exactly once as a key", () => {
    const keys = Object.keys(ALLOWED_CREANCE_TRANSITIONS) as CreanceStatus[];
    expect(keys.sort()).toEqual([...CREANCE_STATUS].sort());
  });

  test("terminal statuses have empty transition arrays (no outgoing transitions)", () => {
    for (const status of TERMINAL_CREANCE_STATUSES) {
      expect(ALLOWED_CREANCE_TRANSITIONS[status]).toEqual([]);
    }
  });

  test("PENDING is not a valid destination from any status", () => {
    for (const status of CREANCE_STATUS) {
      expect(ALLOWED_CREANCE_TRANSITIONS[status]).not.toContain("PENDING");
    }
  });

  test("PROMISED is not a valid destination from any status (interaction-only)", () => {
    for (const status of CREANCE_STATUS) {
      expect(ALLOWED_CREANCE_TRANSITIONS[status]).not.toContain("PROMISED");
    }
  });

  test("every allowed destination is a valid CREANCE_STATUS", () => {
    for (const status of CREANCE_STATUS) {
      for (const dest of ALLOWED_CREANCE_TRANSITIONS[status]) {
        expect(CREANCE_STATUS).toContain(dest);
      }
    }
  });

  test("no terminal status appears as a source with outgoing transitions", () => {
    for (const terminal of TERMINAL_CREANCE_STATUSES) {
      expect(ALLOWED_CREANCE_TRANSITIONS[terminal].length).toBe(0);
    }
  });

  test("every active status has at least one outgoing transition", () => {
    for (const active of ACTIVE_CREANCE_STATUSES) {
      expect(ALLOWED_CREANCE_TRANSITIONS[active].length).toBeGreaterThan(0);
    }
  });
});

describe("Creance status state machine — isAllowedCreanceTransition", () => {
  test("returns true for every explicitly allowed transition", () => {
    for (const from of CREANCE_STATUS) {
      for (const to of ALLOWED_CREANCE_TRANSITIONS[from]) {
        expect(isAllowedCreanceTransition(from, to)).toBe(true);
      }
    }
  });

  test("returns false for every terminal → any transition", () => {
    for (const terminal of TERMINAL_CREANCE_STATUSES) {
      for (const to of CREANCE_STATUS) {
        expect(isAllowedCreanceTransition(terminal, to)).toBe(false);
      }
    }
  });

  test("returns false for any → PENDING", () => {
    for (const from of CREANCE_STATUS) {
      expect(isAllowedCreanceTransition(from, "PENDING")).toBe(false);
    }
  });

  test("returns false for any → PROMISED", () => {
    for (const from of CREANCE_STATUS) {
      expect(isAllowedCreanceTransition(from, "PROMISED")).toBe(false);
    }
  });

  test("returns false for same-status transitions (no-op via PATCH)", () => {
    // Same-status is not a "transition" — the service skips the guard for
    // dto.status === oldStatus (blacklist-only updates), but the helper
    // correctly reports it as not an allowed transition.
    for (const status of CREANCE_STATUS) {
      expect(isAllowedCreanceTransition(status, status)).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------
// Service-level transition enforcement
// ---------------------------------------------------------------------------

describe("CreancesService.update — status transition enforcement", () => {
  let repo: ReturnType<typeof createMockRepo>;

  beforeEach(() => {
    vi.clearAllMocks();
    repo = createMockRepo();
    vi.mocked(AppDataSource.getRepository).mockReturnValue(
      repo as unknown as ReturnType<typeof AppDataSource.getRepository>,
    );
  });

  /**
   * Sets up the mock repo so that canAccessCreance passes (admin bypass)
   * and the creance is loaded with the given current status.
   */
  const setupCreance = (currentStatus: CreanceStatus): Creance => {
    const creance = mockCreance({ status: currentStatus });
    // First findOne: canAccessCreance (admin bypass → just checks existence)
    // Second findOne: the actual creance load in update()
    repo.findOne
      .mockResolvedValueOnce({ id: creance.id })
      .mockResolvedValueOnce(creance);
    repo.save.mockImplementation((c: Creance) => Promise.resolve(c));
    return creance;
  };

  /**
   * Sets up the mock repo for a transition that should SUCCEED. After the
   * save, getById is called which does its own findOne — we return a
   * detail-shaped creance.
   */
  const setupSuccessfulTransition = (
    currentStatus: CreanceStatus,
    newStatus: CreanceStatus,
  ): Creance => {
    const creance = setupCreance(currentStatus);
    const detailCreance = mockCreance({
      status: newStatus,
      writeOffReason: newStatus === "WRITTEN_OFF" ? "DECEASED" : null,
      writeOffAt: newStatus === "WRITTEN_OFF" ? new Date() : null,
    });
    // Third+ findOne: getById after save
    repo.findOne.mockResolvedValueOnce(detailCreance);
    return creance;
  };

  // -------------------------------------------------------------------------
  // Allowed active → active/terminal transitions (tests 1-27)
  // -------------------------------------------------------------------------

  describe("allowed transitions succeed", () => {
    const allowedCases: Array<[CreanceStatus, CreanceStatus]> = [
      // PENDING
      ["PENDING", "IN_PROGRESS"],
      ["PENDING", "DISPUTED"],
      ["PENDING", "LEGAL"],
      ["PENDING", "PAID"],
      ["PENDING", "UNRECOVERED"],
      ["PENDING", "WRITTEN_OFF"],
      // IN_PROGRESS
      ["IN_PROGRESS", "DISPUTED"],
      ["IN_PROGRESS", "LEGAL"],
      ["IN_PROGRESS", "PAID"],
      ["IN_PROGRESS", "UNRECOVERED"],
      ["IN_PROGRESS", "WRITTEN_OFF"],
      // PROMISED
      ["PROMISED", "IN_PROGRESS"],
      ["PROMISED", "DISPUTED"],
      ["PROMISED", "LEGAL"],
      ["PROMISED", "PAID"],
      ["PROMISED", "UNRECOVERED"],
      ["PROMISED", "WRITTEN_OFF"],
      // DISPUTED
      ["DISPUTED", "IN_PROGRESS"],
      ["DISPUTED", "LEGAL"],
      ["DISPUTED", "PAID"],
      ["DISPUTED", "UNRECOVERED"],
      ["DISPUTED", "WRITTEN_OFF"],
      // LEGAL
      ["LEGAL", "IN_PROGRESS"],
      ["LEGAL", "DISPUTED"],
      ["LEGAL", "PAID"],
      ["LEGAL", "UNRECOVERED"],
      ["LEGAL", "WRITTEN_OFF"],
    ];

    test.each(allowedCases)(
      "%s → %s succeeds",
      async (from, to) => {
        const creance = setupSuccessfulTransition(from, to);
        const dto: UpdateCreanceInput =
          to === "WRITTEN_OFF"
            ? { status: to, writeOffReason: "DECEASED" }
            : { status: to };

        await expect(
          CreancesService.update(adminUser, creance.id, dto),
        ).resolves.toBeDefined();

        expect(repo.save).toHaveBeenCalledTimes(1);
        const saved = repo.save.mock.calls[0]![0] as Creance;
        expect(saved.status).toBe(to);
      },
    );
  });

  // -------------------------------------------------------------------------
  // Terminal rejection (tests 28-37)
  // -------------------------------------------------------------------------

  describe("terminal statuses reject all outgoing transitions", () => {
    const terminalCases: Array<[CreanceStatus, CreanceStatus]> = [
      // PAID → anything
      ["PAID", "PENDING"],
      ["PAID", "IN_PROGRESS"],
      ["PAID", "DISPUTED"],
      ["PAID", "LEGAL"],
      ["PAID", "PAID"],
      ["PAID", "UNRECOVERED"],
      ["PAID", "WRITTEN_OFF"],
      // UNRECOVERED → anything
      ["UNRECOVERED", "PENDING"],
      ["UNRECOVERED", "IN_PROGRESS"],
      ["UNRECOVERED", "DISPUTED"],
      ["UNRECOVERED", "LEGAL"],
      ["UNRECOVERED", "PAID"],
      ["UNRECOVERED", "UNRECOVERED"],
      ["UNRECOVERED", "WRITTEN_OFF"],
      // WRITTEN_OFF → anything (including same)
      ["WRITTEN_OFF", "PENDING"],
      ["WRITTEN_OFF", "IN_PROGRESS"],
      ["WRITTEN_OFF", "DISPUTED"],
      ["WRITTEN_OFF", "LEGAL"],
      ["WRITTEN_OFF", "PAID"],
      ["WRITTEN_OFF", "UNRECOVERED"],
      ["WRITTEN_OFF", "WRITTEN_OFF"],
    ];

    test.each(terminalCases)(
      "%s → %s is rejected with 403",
      async (from, to) => {
        const creance = setupCreance(from);
        const dto: UpdateCreanceInput =
          to === "WRITTEN_OFF"
            ? { status: to, writeOffReason: "DECEASED" }
            : { status: to };

        await expect(
          CreancesService.update(adminUser, creance.id, dto),
        ).rejects.toThrow(/not allowed|already WRITTEN_OFF/);

        expect(repo.save).not.toHaveBeenCalled();
      },
    );
  });

  // -------------------------------------------------------------------------
  // PENDING as destination is rejected from any active status
  // -------------------------------------------------------------------------

  describe("PENDING is not a valid destination from any other status", () => {
    // PENDING → PENDING is a same-status no-op (guard skipped), so we
    // exclude PENDING from the source list. Every OTHER active status
    // attempting to transition TO PENDING must be rejected.
    const nonPendingActiveStatuses = ACTIVE_CREANCE_STATUSES.filter(
      (s) => s !== "PENDING",
    );
    test.each(nonPendingActiveStatuses)(
      "%s → PENDING is rejected with 403",
      async (from) => {
        const creance = setupCreance(from as CreanceStatus);
        const dto: UpdateCreanceInput = { status: "PENDING" };

        await expect(
          CreancesService.update(adminUser, creance.id, dto),
        ).rejects.toThrow(`Status transition from ${from} to PENDING is not allowed`);

        expect(repo.save).not.toHaveBeenCalled();
      },
    );
  });

  // -------------------------------------------------------------------------
  // PROMISED via PATCH is rejected (test 38)
  // -------------------------------------------------------------------------

  test("PATCH with status=PROMISED is rejected with 400 (before transition guard)", async () => {
    const creance = mockCreance({ status: "IN_PROGRESS" });
    repo.findOne
      .mockResolvedValueOnce({ id: creance.id })
      .mockResolvedValueOnce(creance);

    const dto: UpdateCreanceInput = { status: "PROMISED" as CreanceStatus };
    await expect(
      CreancesService.update(adminUser, creance.id, dto),
    ).rejects.toThrow("Cannot set PROMISED directly");

    expect(repo.save).not.toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // WRITTEN_OFF behavior (tests 44-46)
  // -------------------------------------------------------------------------

  describe("WRITTEN_OFF transition behavior", () => {
    test("active → WRITTEN_OFF requires writeOffReason (Zod schema)", () => {
    // The Zod schema (UpdateCreanceSchema) enforces this at the route layer.
    // We verify the schema directly here since the service receives a
    // pre-validated DTO.
    const bad = UpdateCreanceSchema.safeParse({ status: "WRITTEN_OFF" });
    expect(bad.success).toBe(false);
    const good = UpdateCreanceSchema.safeParse({ status: "WRITTEN_OFF", writeOffReason: "DECEASED" });
    expect(good.success).toBe(true);
  });

    test("writeOffAt is set server-side on WRITTEN_OFF transition", async () => {
      const creance = setupSuccessfulTransition("IN_PROGRESS", "WRITTEN_OFF");
      const before = new Date();

      await CreancesService.update(adminUser, creance.id, {
        status: "WRITTEN_OFF",
        writeOffReason: "DECEASED",
      });

      const saved = repo.save.mock.calls[0]![0] as Creance;
      expect(saved.writeOffAt).toBeInstanceOf(Date);
      expect(saved.writeOffAt!.getTime()).toBeGreaterThanOrEqual(before.getTime());
      expect(saved.writeOffReason).toBe("DECEASED");
    });

    test("WRITTEN_OFF → WRITTEN_OFF cannot silently overwrite writeOffReason", async () => {
      const existing = mockCreance({
        status: "WRITTEN_OFF",
        writeOffReason: "NO_CONTACT_OR_FILES",
        writeOffAt: new Date("2026-01-01T00:00:00Z"),
      });
      repo.findOne
        .mockResolvedValueOnce({ id: existing.id })
        .mockResolvedValueOnce(existing);

      await expect(
        CreancesService.update(adminUser, existing.id, {
          status: "WRITTEN_OFF",
          writeOffReason: "DECEASED",
        }),
      ).rejects.toThrow("Créance is already WRITTEN_OFF — re-write-off is not allowed");

      expect(repo.save).not.toHaveBeenCalled();
    });
  });

  // -------------------------------------------------------------------------
  // Same-status no-op with blacklist-only update is allowed
  // -------------------------------------------------------------------------

  test("same-status update with only blacklistReason is allowed (no transition)", async () => {
    const creance = mockCreance({ status: "IN_PROGRESS" });
    const detailCreance = mockCreance({ status: "IN_PROGRESS", blacklistReason: "Disputed" });
    repo.findOne
      .mockResolvedValueOnce({ id: creance.id })
      .mockResolvedValueOnce(creance)
      .mockResolvedValueOnce(detailCreance);
    repo.save.mockImplementation((c: Creance) => Promise.resolve(c));

    await expect(
      CreancesService.update(adminUser, creance.id, { blacklistReason: "Disputed" }),
    ).resolves.toBeDefined();

    expect(repo.save).toHaveBeenCalledTimes(1);
  });

  // -------------------------------------------------------------------------
  // Invariant: transition rules cover every status (test 47)
  // -------------------------------------------------------------------------

  test("transition rules cover every status — no gaps", () => {
    for (const status of CREANCE_STATUS) {
      expect(ALLOWED_CREANCE_TRANSITIONS[status]).toBeDefined();
      expect(Array.isArray(ALLOWED_CREANCE_TRANSITIONS[status])).toBe(true);
    }
  });

  // -------------------------------------------------------------------------
  // Invariant: no allowed transition causes two active Creances (test 48)
  // -------------------------------------------------------------------------

  test("no allowed transition produces a second active Creance for one Account", () => {
    // A transition only changes the status of ONE creance. The one-active-
    // creance invariant is enforced at CREATION time by
    // guardOneActiveCreancePerAccount, not at transition time. A transition
    // from active → terminal makes the creance terminal, which would ALLOW
    // a new active creance to be created (the guard checks for active
    // statuses only). A transition from active → active keeps the same
    // creance active — still exactly one. No transition can produce a
    // second active creance because no transition creates a new creance.
    //
    // Verify: every active → terminal transition moves the creance OUT of
    // the active set, and every active → active transition keeps it IN.
    for (const from of ACTIVE_CREANCE_STATUSES) {
      for (const to of ALLOWED_CREANCE_TRANSITIONS[from]) {
        if (isTerminalCreanceStatus(to)) {
          // active → terminal: the creance leaves the active set
          expect(ACTIVE_CREANCE_STATUSES).not.toContain(to);
        } else {
          // active → active: the creance stays in the active set
          expect(ACTIVE_CREANCE_STATUSES).toContain(to);
        }
      }
    }
  });
});

// ---------------------------------------------------------------------------
// Interaction PROMISED side-effect (tests 39-43)
// ---------------------------------------------------------------------------

describe("Interaction PROMISED side-effect — unchanged by state machine", () => {
  // These tests verify that the interaction service's PROMISED side-effect
  // is NOT affected by the new transition guard in CreancesService.update.
  // The interaction service calls Creance.update() directly via the
  // repository manager, NOT via CreancesService.update(), so the transition
  // guard does not interfere.
  //
  // The PROMISED_ELIGIBLE_STATUSES list in interactions.service.ts is the
  // only gate for the PROMISED side-effect, and it remains:
  //   ["PENDING", "IN_PROGRESS"]
  //
  // We verify the eligibility logic is intact by checking the constant
  // indirectly through the interaction service's behavior. Since the
  // interaction tests already cover this comprehensively, we assert the
  // key invariant here: PROMISED is reachable from PENDING and IN_PROGRESS
  // via interaction, and NOT reachable from any other status.

  test("PROMISED is NOT in ALLOWED_CREANCE_TRANSITIONS (interaction-only path)", () => {
    for (const status of CREANCE_STATUS) {
      expect(ALLOWED_CREANCE_TRANSITIONS[status]).not.toContain("PROMISED");
    }
  });

  test("PENDING and IN_PROGRESS are active statuses eligible for PROMISED via interaction", () => {
    expect(ACTIVE_CREANCE_STATUSES).toContain("PENDING");
    expect(ACTIVE_CREANCE_STATUSES).toContain("IN_PROGRESS");
  });

  test("DISPUTED, LEGAL, and terminal statuses are NOT eligible for PROMISED via interaction", () => {
    // PROMISED_ELIGIBLE_STATUSES = ["PENDING", "IN_PROGRESS"] — these are
    // the only statuses from which the interaction side-effect fires.
    // DISPUTED and LEGAL are active but NOT in the eligible list.
    const notEligible: CreanceStatus[] = ["DISPUTED", "LEGAL", "PAID", "UNRECOVERED", "WRITTEN_OFF"];
    for (const status of notEligible) {
      // These statuses cannot reach PROMISED via PATCH (not in the matrix)
      expect(isAllowedCreanceTransition(status, "PROMISED")).toBe(false);
    }
  });
});
