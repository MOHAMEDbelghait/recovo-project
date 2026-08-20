import { describe, test, expect } from "vitest";
import {
  ACCOUNT_ROLLUP_STATUS_PRIORITY,
  computeAccountRollupStatus,
} from "../constants/accountRollupStatus.js";
import { CREANCE_STATUS } from "../entities/Creance.js";

describe("Account rollup status — derived from an account's créance statuses", () => {
  describe("computeAccountRollupStatus picks the highest-attention status present", () => {
    test("returns null for an empty créance list (defensive — doesn't occur by construction)", () => {
      expect(computeAccountRollupStatus([])).toBe(null);
    });

    test("single créance → that créance's status", () => {
      expect(computeAccountRollupStatus(["PENDING"])).toBe("PENDING");
      expect(computeAccountRollupStatus(["PAID"])).toBe("PAID");
      expect(computeAccountRollupStatus(["LEGAL"])).toBe("LEGAL");
    });

    test("LEGAL wins over every other status (highest attention)", () => {
      for (const status of CREANCE_STATUS) {
        if (status === "LEGAL") continue;
        expect(computeAccountRollupStatus(["PAID", "LEGAL", status])).toBe("LEGAL");
      }
    });

    test("DISPUTED wins over every non-LEGAL status", () => {
      for (const status of CREANCE_STATUS) {
        if (status === "LEGAL" || status === "DISPUTED") continue;
        expect(computeAccountRollupStatus([status, "DISPUTED", "PAID"])).toBe("DISPUTED");
      }
    });

    test("proposed full priority order holds pairwise (each rank beats every lower rank)", () => {
      for (let i = 0; i < ACCOUNT_ROLLUP_STATUS_PRIORITY.length; i += 1) {
        for (let j = i + 1; j < ACCOUNT_ROLLUP_STATUS_PRIORITY.length; j += 1) {
          const higher = ACCOUNT_ROLLUP_STATUS_PRIORITY[i];
          const lower = ACCOUNT_ROLLUP_STATUS_PRIORITY[j];
          expect(computeAccountRollupStatus([lower, higher])).toBe(higher);
        }
      }
    });

    test("PAID is the lowest-priority status (loses to everything)", () => {
      for (const status of CREANCE_STATUS) {
        if (status === "PAID") continue;
        expect(computeAccountRollupStatus(["PAID", status])).toBe(status);
      }
    });

    test("order-independent — same set of statuses yields the same rollup regardless of input order", () => {
      const set = ["PAID", "PENDING", "IN_PROGRESS", "LEGAL"] as const;
      expect(computeAccountRollupStatus([...set])).toBe(
        computeAccountRollupStatus([...set].reverse()),
      );
    });

    test("duplicates don't change the result", () => {
      expect(computeAccountRollupStatus(["PENDING", "PENDING", "PENDING"])).toBe("PENDING");
      expect(computeAccountRollupStatus(["PAID", "LEGAL", "LEGAL", "PAID"])).toBe("LEGAL");
    });
  });

  describe("ACCOUNT_ROLLUP_STATUS_PRIORITY invariants", () => {
    test("covers every CREANCE_STATUS value — no status is silently dropped by the rollup", () => {
      for (const status of CREANCE_STATUS) {
        expect(ACCOUNT_ROLLUP_STATUS_PRIORITY).toContain(status);
      }
      expect(ACCOUNT_ROLLUP_STATUS_PRIORITY.length).toBe(CREANCE_STATUS.length);
    });

    test("has no duplicates", () => {
      const unique = new Set(ACCOUNT_ROLLUP_STATUS_PRIORITY);
      expect(unique.size).toBe(ACCOUNT_ROLLUP_STATUS_PRIORITY.length);
    });

    // ⚠️ The priority order itself is an ASSUMPTION, not a confirmed business
    // rule — see the constant's doc comment. This test pins the currently
    // proposed order so a future reorder is an intentional, visible change
    // rather than an accidental drift. If the business confirms a different
    // order, update ACCOUNT_ROLLUP_STATUS_PRIORITY and this test together.
    test("currently-proposed priority order (LEGAL > DISPUTED > IN_PROGRESS > PROMISED > PENDING > UNRECOVERED > WRITTEN_OFF > PAID)", () => {
      expect([...ACCOUNT_ROLLUP_STATUS_PRIORITY]).toEqual([
        "LEGAL",
        "DISPUTED",
        "IN_PROGRESS",
        "PROMISED",
        "PENDING",
        "UNRECOVERED",
        "WRITTEN_OFF",
        "PAID",
      ]);
    });
  });
});
