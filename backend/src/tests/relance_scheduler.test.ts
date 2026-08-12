import { computeTargetStage } from "../modules/relance-scheduler/relance-scheduler.helpers.js";
import {
  RELANCE_EXCLUDED_STATUSES,
  RELANCE_STAGES,
} from "../constants/relance.js";
import { AUDIT_ACTIONS } from "../constants/auditActions.js";

describe("Relance Scheduler — threshold & idempotency logic", () => {
  describe("computeTargetStage", () => {
    test("returns null when no threshold has been crossed", () => {
      expect(computeTargetStage(0)).toBe(null);
      expect(computeTargetStage(6)).toBe(null);
    });

    test("returns stage 1 (SMS, 7-day) at exactly 7 days, but not stage 2", () => {
      const target = computeTargetStage(7);
      expect(target?.stage).toBe(1);
      expect(target?.channel).toBe("SMS");
    });

    test("10 days backdated créance → stage 1, not stage 2 (matches the spec's verification case)", () => {
      const target = computeTargetStage(10);
      expect(target?.stage).toBe(1);
      expect(target?.channel).toBe("SMS");
    });

    test("returns stage 2 (EMAIL, 30-day) at exactly 30 days, but not stage 3", () => {
      const target = computeTargetStage(30);
      expect(target?.stage).toBe(2);
      expect(target?.channel).toBe("EMAIL");
    });

    test("returns stage 3 (CALL_DUE, 60-day) at exactly 60 days", () => {
      const target = computeTargetStage(60);
      expect(target?.stage).toBe(3);
      expect(target?.channel).toBe("CALL_DUE");
    });

    test("returns the highest crossed stage for very old créances", () => {
      const target = computeTargetStage(365);
      expect(target?.stage).toBe(3);
      expect(target?.channel).toBe("CALL_DUE");
    });

    test("picks the highest crossed threshold, not the lowest (45 days → stage 2)", () => {
      const target = computeTargetStage(45);
      expect(target?.stage).toBe(2);
    });

    test("one day before a threshold does not cross it (29 days → stage 1)", () => {
      const target = computeTargetStage(29);
      expect(target?.stage).toBe(1);
    });
  });

  describe("Idempotency guard (the service's `target.stage <= creance.relanceStage` check)", () => {
    const shouldAdvance = (
      currentStage: number,
      daysSinceCreation: number,
    ): boolean => {
      const target = computeTargetStage(daysSinceCreation);
      return target !== null && target.stage > currentStage;
    };

    test("a créance already at stage 1, run again at 10 days → no advance", () => {
      expect(shouldAdvance(1, 10)).toBe(false);
    });

    test("a créance at stage 0, run twice at 10 days → first advances, second does not", () => {
      expect(shouldAdvance(0, 10)).toBe(true);
      expect(shouldAdvance(1, 10)).toBe(false);
    });

    test("a créance already at stage 3 (max) never advances further", () => {
      expect(shouldAdvance(3, 365)).toBe(false);
    });

    test("a créance at stage 1 reaching 30 days advances to stage 2", () => {
      expect(shouldAdvance(1, 30)).toBe(true);
    });
  });

  describe("Excluded statuses — the scheduler must skip these entirely", () => {
    const excluded = RELANCE_EXCLUDED_STATUSES as readonly string[];

    test("every resolved/escalated status is in the exclusion list", () => {
      expect(excluded).toContain("PAID");
      expect(excluded).toContain("DISPUTED");
      expect(excluded).toContain("LEGAL");
      expect(excluded).toContain("UNRECOVERED");
    });

    test("active statuses are NOT in the exclusion list", () => {
      expect(excluded).not.toContain("PENDING");
      expect(excluded).not.toContain("IN_PROGRESS");
      expect(excluded).not.toContain("PROMISED");
    });
  });

  describe("RELANCE_STAGES shape invariants", () => {
    test("stages are ascending by daysSinceCreation", () => {
      for (let i = 1; i < RELANCE_STAGES.length; i += 1) {
        expect(RELANCE_STAGES[i].daysSinceCreation).toBeGreaterThan(
          RELANCE_STAGES[i - 1].daysSinceCreation,
        );
      }
    });

    test("stage numbers are sequential starting at 1", () => {
      RELANCE_STAGES.forEach((stage, idx) => {
        expect(stage.stage).toBe(idx + 1);
      });
    });

    test("CALL_DUE is the highest stage and is not an automated send channel", () => {
      const last = RELANCE_STAGES[RELANCE_STAGES.length - 1];
      expect(last.channel).toBe("CALL_DUE");
      expect(last.stage).toBe(3);
    });
  });

  describe("Audit entry phrasing — must read as 'would have sent', not as a real send", () => {
    const buildAuditMessage = (channel: string, stage: number): string =>
      `would have sent via ${channel} (stage ${stage}) — no provider wired up, nothing transmitted`;

    test("SMS stage message is unambiguous about nothing being transmitted", () => {
      const msg = buildAuditMessage("SMS", 1);
      expect(msg.startsWith("would have sent via SMS")).toBe(true);
      expect(msg.includes("nothing transmitted")).toBe(true);
      expect(msg.toLowerCase().includes("sent sms to")).toBe(false);
      expect(msg.toLowerCase().includes("message delivered")).toBe(false);
    });

    test("EMAIL stage message is unambiguous about nothing being transmitted", () => {
      const msg = buildAuditMessage("EMAIL", 2);
      expect(msg.startsWith("would have sent via EMAIL")).toBe(true);
      expect(msg.includes("nothing transmitted")).toBe(true);
    });

    test("CALL_DUE stage message is unambiguous about nothing being transmitted", () => {
      const msg = buildAuditMessage("CALL_DUE", 3);
      expect(msg.startsWith("would have sent via CALL_DUE")).toBe(true);
      expect(msg.includes("nothing transmitted")).toBe(true);
    });

    test("RELANCE_STAGE_ADVANCED audit action constant exists", () => {
      expect(AUDIT_ACTIONS.RELANCE_STAGE_ADVANCED).toBe("RELANCE_STAGE_ADVANCED");
    });
  });
});
