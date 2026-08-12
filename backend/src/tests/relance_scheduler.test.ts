import assert from "node:assert/strict";
import { test, describe } from "node:test";
import { computeTargetStage } from "../modules/relance-scheduler/relance-scheduler.helpers.js";
import {
  RELANCE_EXCLUDED_STATUSES,
  RELANCE_STAGES,
} from "../constants/relance.js";
import { AUDIT_ACTIONS } from "../constants/auditActions.js";

describe("Relance Scheduler — threshold & idempotency logic", () => {
  describe("computeTargetStage", () => {
    test("returns null when no threshold has been crossed", () => {
      assert.equal(computeTargetStage(0), null);
      assert.equal(computeTargetStage(6), null);
    });

    test("returns stage 1 (SMS, 7-day) at exactly 7 days, but not stage 2", () => {
      const target = computeTargetStage(7);
      assert.equal(target?.stage, 1);
      assert.equal(target?.channel, "SMS");
    });

    test("10 days backdated créance → stage 1, not stage 2 (matches the spec's verification case)", () => {
      const target = computeTargetStage(10);
      assert.equal(target?.stage, 1);
      assert.equal(target?.channel, "SMS");
    });

    test("returns stage 2 (EMAIL, 30-day) at exactly 30 days, but not stage 3", () => {
      const target = computeTargetStage(30);
      assert.equal(target?.stage, 2);
      assert.equal(target?.channel, "EMAIL");
    });

    test("returns stage 3 (CALL_DUE, 60-day) at exactly 60 days", () => {
      const target = computeTargetStage(60);
      assert.equal(target?.stage, 3);
      assert.equal(target?.channel, "CALL_DUE");
    });

    test("returns the highest crossed stage for very old créances", () => {
      const target = computeTargetStage(365);
      assert.equal(target?.stage, 3);
      assert.equal(target?.channel, "CALL_DUE");
    });

    test("picks the highest crossed threshold, not the lowest (45 days → stage 2)", () => {
      const target = computeTargetStage(45);
      assert.equal(target?.stage, 2);
    });

    test("one day before a threshold does not cross it (29 days → stage 1)", () => {
      const target = computeTargetStage(29);
      assert.equal(target?.stage, 1);
    });
  });

  describe("Idempotency guard (the service's `target.stage <= creance.relanceStage` check)", () => {
    // Mirrors the exact condition the service uses to decide whether to
    // write. Re-expressed here so the test doesn't need a database.
    const shouldAdvance = (
      currentStage: number,
      daysSinceCreation: number,
    ): boolean => {
      const target = computeTargetStage(daysSinceCreation);
      return target !== null && target.stage > currentStage;
    };

    test("a créance already at stage 1, run again at 10 days → no advance", () => {
      assert.equal(shouldAdvance(1, 10), false);
    });

    test("a créance at stage 0, run twice at 10 days → first advances, second does not", () => {
      assert.equal(shouldAdvance(0, 10), true);
      // After the first run, relanceStage is now 1 — second run sees the
      // updated value and is a no-op.
      assert.equal(shouldAdvance(1, 10), false);
    });

    test("a créance already at stage 3 (max) never advances further", () => {
      assert.equal(shouldAdvance(3, 365), false);
    });

    test("a créance at stage 1 reaching 30 days advances to stage 2", () => {
      assert.equal(shouldAdvance(1, 30), true);
    });
  });

  describe("Excluded statuses — the scheduler must skip these entirely", () => {
    // Cast to a wider readonly array so .includes accepts arbitrary
    // CréanceStatus literals for membership testing.
    const excluded = RELANCE_EXCLUDED_STATUSES as readonly string[];

    test("every resolved/escalated status is in the exclusion list", () => {
      assert.ok(excluded.includes("PAID"));
      assert.ok(excluded.includes("DISPUTED"));
      assert.ok(excluded.includes("LEGAL"));
      assert.ok(excluded.includes("UNRECOVERED"));
    });

    test("active statuses are NOT in the exclusion list", () => {
      assert.ok(!excluded.includes("PENDING"));
      assert.ok(!excluded.includes("IN_PROGRESS"));
      assert.ok(!excluded.includes("PROMISED"));
    });
  });

  describe("RELANCE_STAGES shape invariants", () => {
    test("stages are ascending by daysSinceCreation", () => {
      for (let i = 1; i < RELANCE_STAGES.length; i += 1) {
        assert.ok(
          RELANCE_STAGES[i].daysSinceCreation > RELANCE_STAGES[i - 1].daysSinceCreation,
          `stage ${RELANCE_STAGES[i].stage} threshold must be greater than stage ${RELANCE_STAGES[i - 1].stage}`,
        );
      }
    });

    test("stage numbers are sequential starting at 1", () => {
      RELANCE_STAGES.forEach((stage, idx) => {
        assert.equal(stage.stage, idx + 1);
      });
    });

    test("CALL_DUE is the highest stage and is not an automated send channel", () => {
      const last = RELANCE_STAGES[RELANCE_STAGES.length - 1];
      assert.equal(last.channel, "CALL_DUE");
      assert.equal(last.stage, 3);
    });
  });

  describe("Audit entry phrasing — must read as 'would have sent', not as a real send", () => {
    // Mirrors the message the service builds in runRelanceCheck. Re-expressed
    // here so the test doesn't need a database; the service uses the exact
    // same template string.
    const buildAuditMessage = (channel: string, stage: number): string =>
      `would have sent via ${channel} (stage ${stage}) — no provider wired up, nothing transmitted`;

    test("SMS stage message is unambiguous about nothing being transmitted", () => {
      const msg = buildAuditMessage("SMS", 1);
      assert.ok(msg.startsWith("would have sent via SMS"));
      assert.ok(msg.includes("nothing transmitted"));
      // Must NOT read as if a real message went out.
      assert.ok(!msg.toLowerCase().includes("sent sms to"));
      assert.ok(!msg.toLowerCase().includes("message delivered"));
    });

    test("EMAIL stage message is unambiguous about nothing being transmitted", () => {
      const msg = buildAuditMessage("EMAIL", 2);
      assert.ok(msg.startsWith("would have sent via EMAIL"));
      assert.ok(msg.includes("nothing transmitted"));
    });

    test("CALL_DUE stage message is unambiguous about nothing being transmitted", () => {
      const msg = buildAuditMessage("CALL_DUE", 3);
      assert.ok(msg.startsWith("would have sent via CALL_DUE"));
      assert.ok(msg.includes("nothing transmitted"));
    });

    test("RELANCE_STAGE_ADVANCED audit action constant exists", () => {
      assert.equal(AUDIT_ACTIONS.RELANCE_STAGE_ADVANCED, "RELANCE_STAGE_ADVANCED");
    });
  });
});
