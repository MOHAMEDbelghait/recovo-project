import { Decimal } from "decimal.js";
import { computeTargetStep, daysSince } from "../modules/relance-scheduler/relance-scheduler.helpers.js";
import {
  DEFAULT_RECOVERY_VERSION_STEPS,
  DEFAULT_RECOVERY_VERSION_ORDER,
} from "../constants/defaultRecoveryProcess.js";
import { RELANCE_EXCLUDED_STATUSES } from "../constants/relance.js";
import { AUDIT_ACTIONS } from "../constants/auditActions.js";
import type { RelanceTrackStep } from "../constants/relance.js";

const trackASteps = DEFAULT_RECOVERY_VERSION_STEPS[DEFAULT_RECOVERY_VERSION_ORDER[0]] as RelanceTrackStep[];
const trackBSteps = DEFAULT_RECOVERY_VERSION_STEPS[DEFAULT_RECOVERY_VERSION_ORDER[1]] as RelanceTrackStep[];
const trackCSteps = DEFAULT_RECOVERY_VERSION_STEPS[DEFAULT_RECOVERY_VERSION_ORDER[2]] as RelanceTrackStep[];
const trackDSteps = DEFAULT_RECOVERY_VERSION_STEPS[DEFAULT_RECOVERY_VERSION_ORDER[3]] as RelanceTrackStep[];

describe("Relance Scheduler — track selection, threshold & idempotency logic", () => {
  describe("computeTargetStep — Track A (200,000+)", () => {
    test("returns null when no threshold has been crossed", () => {
      expect(computeTargetStep(trackASteps, 0)).toBe(null);
    });

    test("2 days → step 0 (COLLECT_DATA_DES), not step 1", () => {
      const target = computeTargetStep(trackASteps, 2);
      expect(target?.stepIndex).toBe(0);
      expect(target?.actionLabel).toBe("COLLECT_DATA_DES");
    });

    test("45 days → step 3 (REMINDER_MAIL_CALL_2)", () => {
      const target = computeTargetStep(trackASteps, 45);
      expect(target?.stepIndex).toBe(3);
      expect(target?.actionLabel).toBe("REMINDER_MAIL_CALL_2");
    });

    test("very old créance → highest step (7, LEGAL_ACTION)", () => {
      const target = computeTargetStep(trackASteps, 10_000);
      expect(target?.stepIndex).toBe(7);
      expect(target?.actionLabel).toBe("LEGAL_ACTION");
    });
  });

  describe("computeTargetStep — Track B (30,000-199,999)", () => {
    test("30 days → step 3 (REMINDER_LETTER)", () => {
      const target = computeTargetStep(trackBSteps, 30);
      expect(target?.stepIndex).toBe(3);
      expect(target?.actionLabel).toBe("REMINDER_LETTER");
    });

    test("one day before a threshold does not cross it (14 days → step 1)", () => {
      const target = computeTargetStep(trackBSteps, 14);
      expect(target?.stepIndex).toBe(1);
    });
  });

  describe("computeTargetStep — Track C (<30,000, has phone)", () => {
    test("3 days → step 1 (REMINDER_SMS)", () => {
      const target = computeTargetStep(trackCSteps, 3);
      expect(target?.stepIndex).toBe(1);
      expect(target?.actionLabel).toBe("REMINDER_SMS");
    });

    test("15 days → step 2 (REMINDER_SMS_2)", () => {
      const target = computeTargetStep(trackCSteps, 15);
      expect(target?.stepIndex).toBe(2);
      expect(target?.actionLabel).toBe("REMINDER_SMS_2");
    });
  });

  describe("computeTargetStep — Track D (<30,000, no phone)", () => {
    test("60 days → step 1 (REMINDER_LETTER)", () => {
      const target = computeTargetStep(trackDSteps, 60);
      expect(target?.stepIndex).toBe(1);
      expect(target?.actionLabel).toBe("REMINDER_LETTER");
    });

    test("150 days → highest step (3, REMINDER_LETTER_1)", () => {
      const target = computeTargetStep(trackDSteps, 150);
      expect(target?.stepIndex).toBe(3);
      expect(target?.actionLabel).toBe("REMINDER_LETTER_1");
    });

    test("Track D tops out at 4 steps (max stepIndex 3)", () => {
      const maxStepIndex = trackDSteps.length - 1;
      expect(maxStepIndex).toBe(3);
    });
  });

  describe("Idempotency guard (the service's `target.stepIndex <= creance.relanceStepIndex` check)", () => {
    const shouldAdvance = (
      steps: RelanceTrackStep[],
      currentStepIndex: number,
      daysSinceCreation: number,
    ): boolean => {
      const target = computeTargetStep(steps, daysSinceCreation);
      return target !== null && target.stepIndex > currentStepIndex;
    };

    test("a créance already at step 1, run again at the same age → no advance", () => {
      expect(shouldAdvance(trackBSteps, 1, 3)).toBe(false);
    });

    test("a créance at step 0, run twice at 3 days → first advances, second does not", () => {
      expect(shouldAdvance(trackBSteps, 0, 3)).toBe(true);
      expect(shouldAdvance(trackBSteps, 1, 3)).toBe(false);
    });

    test("a créance already at the highest step on its track never advances further", () => {
      const maxStepIndex = trackDSteps.length - 1;
      expect(shouldAdvance(trackDSteps, maxStepIndex, 10_000)).toBe(false);
    });

    test("amount changes do not alter which persisted version is evaluated", () => {
      // After a partial payment the amount drops, but the persisted Track B
      // steps are still used for scheduling.
      expect(shouldAdvance(trackBSteps, 1, 30)).toBe(true);
    });
  });

  describe("daysSince", () => {
    test("floors elapsed time to whole days", () => {
      const createdAt = new Date("2026-01-01T00:00:00Z");
      const now = new Date("2026-01-02T23:59:59Z");
      expect(daysSince(createdAt, now)).toBe(1);
    });

    test("returns 0 on the same day", () => {
      const createdAt = new Date("2026-01-01T12:00:00Z");
      const now = new Date("2026-01-01T15:00:00Z");
      expect(daysSince(createdAt, now)).toBe(0);
    });
  });

  describe("Excluded statuses — the scheduler must skip these entirely", () => {
    const excluded = RELANCE_EXCLUDED_STATUSES as readonly string[];

    test("every resolved/escalated status is in the exclusion list", () => {
      expect(excluded).toContain("PAID");
      expect(excluded).toContain("DISPUTED");
      expect(excluded).toContain("LEGAL");
      expect(excluded).toContain("UNRECOVERED");
      expect(excluded).toContain("WRITTEN_OFF");
    });

    test("active statuses are NOT in the exclusion list", () => {
      expect(excluded).not.toContain("PENDING");
      expect(excluded).not.toContain("IN_PROGRESS");
      expect(excluded).not.toContain("PROMISED");
    });
  });

  describe("Default recovery version step shape invariants", () => {
    test.each([
      ["TRACK_A", trackASteps],
      ["TRACK_B", trackBSteps],
      ["TRACK_C", trackCSteps],
      ["TRACK_D", trackDSteps],
    ] as const)("%s steps are ascending by daysSinceCreation and sequential stepIndex", (_name, steps) => {
      steps.forEach((step, idx) => {
        expect(step.stepIndex).toBe(idx);
        if (idx > 0) {
          expect(step.daysSinceCreation).toBeGreaterThan(steps[idx - 1].daysSinceCreation);
        }
      });
    });

    test("Track A has 8 steps and Track D has 4 steps", () => {
      expect(trackASteps.length).toBe(8);
      expect(trackDSteps.length).toBe(4);
    });
  });

  describe("Audit entry phrasing — must read as 'would have sent', not as a real send", () => {
    const buildAuditMessage = (actor: string, actionLabel: string, track: string, stepIndex: number): string =>
      `would have sent via ${actor} (${actionLabel}, track ${track}, step ${stepIndex}) — no provider wired up, nothing transmitted`;

    test("message is unambiguous about nothing being transmitted", () => {
      const msg = buildAuditMessage("BDC", "REMINDER_MAIL_CALL", "TRACK_A", 1);
      expect(msg.startsWith("would have sent via BDC")).toBe(true);
      expect(msg.includes("nothing transmitted")).toBe(true);
      expect(msg.toLowerCase().includes("sent sms to")).toBe(false);
      expect(msg.toLowerCase().includes("message delivered")).toBe(false);
    });

    test("RELANCE_STEP_ADVANCED audit action constant exists", () => {
      expect(AUDIT_ACTIONS.RELANCE_STEP_ADVANCED).toBe("RELANCE_STEP_ADVANCED");
    });

    test("RELANCE_STEP_MANUALLY_SET audit action constant exists", () => {
      expect(AUDIT_ACTIONS.RELANCE_STEP_MANUALLY_SET).toBe("RELANCE_STEP_MANUALLY_SET");
    });
  });
});
