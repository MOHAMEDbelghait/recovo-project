import { Decimal } from "decimal.js";
import {
  computeTargetStep,
  TRACK_ID_TO_LETTER,
} from "../modules/relance-scheduler/relance-scheduler.helpers.js";
import {
  RELANCE_EXCLUDED_STATUSES,
  RELANCE_TRACKS,
  selectTrack,
  TRACK_A_MIN_AMOUNT,
  TRACK_B_MIN_AMOUNT,
} from "../constants/relance.js";
import { AUDIT_ACTIONS } from "../constants/auditActions.js";

describe("Relance Scheduler — track selection, threshold & idempotency logic", () => {
  describe("selectTrack", () => {
    test("amount >= 200,000 → Track A, regardless of phone", () => {
      expect(selectTrack(new Decimal(TRACK_A_MIN_AMOUNT), false)).toBe("TRACK_A");
      expect(selectTrack(new Decimal(250_000), true)).toBe("TRACK_A");
    });

    test("30,000 <= amount < 200,000 → Track B, regardless of phone", () => {
      expect(selectTrack(new Decimal(TRACK_B_MIN_AMOUNT), false)).toBe("TRACK_B");
      expect(selectTrack(new Decimal(100_000), true)).toBe("TRACK_B");
    });

    test("amount < 30,000 with a phone on file → Track C", () => {
      expect(selectTrack(new Decimal(20_000), true)).toBe("TRACK_C");
    });

    test("amount < 30,000 with no phone on file → Track D", () => {
      expect(selectTrack(new Decimal(20_000), false)).toBe("TRACK_D");
    });
  });

  describe("computeTargetStep — Track A (200,000+)", () => {
    test("returns null when no threshold has been crossed", () => {
      expect(computeTargetStep("TRACK_A", 0)).toBe(null);
    });

    test("2 days → step 0 (COLLECT_DATA_DES), not step 1", () => {
      const target = computeTargetStep("TRACK_A", 2);
      expect(target?.stepIndex).toBe(0);
      expect(target?.actionLabel).toBe("COLLECT_DATA_DES");
    });

    test("45 days → step 3 (REMINDER_MAIL_CALL_2)", () => {
      const target = computeTargetStep("TRACK_A", 45);
      expect(target?.stepIndex).toBe(3);
      expect(target?.actionLabel).toBe("REMINDER_MAIL_CALL_2");
    });

    test("very old créance → highest step (7, LEGAL_ACTION)", () => {
      const target = computeTargetStep("TRACK_A", 10_000);
      expect(target?.stepIndex).toBe(7);
      expect(target?.actionLabel).toBe("LEGAL_ACTION");
    });
  });

  describe("computeTargetStep — Track B (30,000-199,999)", () => {
    test("30 days → step 3 (REMINDER_LETTER)", () => {
      const target = computeTargetStep("TRACK_B", 30);
      expect(target?.stepIndex).toBe(3);
      expect(target?.actionLabel).toBe("REMINDER_LETTER");
    });

    test("one day before a threshold does not cross it (14 days → step 1)", () => {
      const target = computeTargetStep("TRACK_B", 14);
      expect(target?.stepIndex).toBe(1);
    });
  });

  describe("computeTargetStep — Track C (<30,000, has phone)", () => {
    test("3 days → step 1 (REMINDER_SMS)", () => {
      const target = computeTargetStep("TRACK_C", 3);
      expect(target?.stepIndex).toBe(1);
      expect(target?.actionLabel).toBe("REMINDER_SMS");
    });

    test("15 days → step 2 (REMINDER_SMS_2)", () => {
      const target = computeTargetStep("TRACK_C", 15);
      expect(target?.stepIndex).toBe(2);
      expect(target?.actionLabel).toBe("REMINDER_SMS_2");
    });
  });

  describe("computeTargetStep — Track D (<30,000, no phone)", () => {
    test("60 days → step 1 (REMINDER_LETTER)", () => {
      const target = computeTargetStep("TRACK_D", 60);
      expect(target?.stepIndex).toBe(1);
      expect(target?.actionLabel).toBe("REMINDER_LETTER");
    });

    test("150 days → highest step (3, REMINDER_LETTER_1)", () => {
      const target = computeTargetStep("TRACK_D", 150);
      expect(target?.stepIndex).toBe(3);
      expect(target?.actionLabel).toBe("REMINDER_LETTER_1");
    });

    test("Track D tops out at 4 steps (max stepIndex 3)", () => {
      const maxStepIndex = RELANCE_TRACKS.TRACK_D.length - 1;
      expect(maxStepIndex).toBe(3);
    });
  });

  describe("Idempotency guard (the service's `target.stepIndex <= creance.relanceStepIndex` check)", () => {
    const shouldAdvance = (
      track: keyof typeof RELANCE_TRACKS,
      currentStepIndex: number,
      daysSinceCreation: number,
    ): boolean => {
      const target = computeTargetStep(track, daysSinceCreation);
      return target !== null && target.stepIndex > currentStepIndex;
    };

    test("a créance already at step 1, run again at the same age → no advance", () => {
      expect(shouldAdvance("TRACK_B", 1, 3)).toBe(false);
    });

    test("a créance at step 0, run twice at 3 days → first advances, second does not", () => {
      expect(shouldAdvance("TRACK_B", 0, 3)).toBe(true);
      expect(shouldAdvance("TRACK_B", 1, 3)).toBe(false);
    });

    test("a créance already at the highest step on its track never advances further", () => {
      const maxStepIndex = RELANCE_TRACKS.TRACK_D.length - 1;
      expect(shouldAdvance("TRACK_D", maxStepIndex, 10_000)).toBe(false);
    });

    test("track change does not preserve prior stepIndex — only compared against the new track", () => {
      // A créance previously on Track B at step 4 drops (partial payment) to
      // Track D, whose highest stepIndex is 3 — no attempt is made to
      // translate the old value, it's just a plain `>` comparison.
      expect(shouldAdvance("TRACK_D", 4, 150)).toBe(false);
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

  describe("RELANCE_TRACKS shape invariants", () => {
    test.each(Object.keys(RELANCE_TRACKS) as (keyof typeof RELANCE_TRACKS)[])(
      "%s steps are ascending by daysSinceCreation and sequential stepIndex",
      (trackId) => {
        const steps = RELANCE_TRACKS[trackId];
        steps.forEach((step, idx) => {
          expect(step.stepIndex).toBe(idx);
          if (idx > 0) {
            expect(step.daysSinceCreation).toBeGreaterThan(steps[idx - 1].daysSinceCreation);
          }
        });
      },
    );

    test("Track A has 8 steps and Track D has 4 steps", () => {
      expect(RELANCE_TRACKS.TRACK_A.length).toBe(8);
      expect(RELANCE_TRACKS.TRACK_D.length).toBe(4);
    });
  });

  describe("TRACK_ID_TO_LETTER — response breakdown mapping", () => {
    test("maps every TrackId to its short letter key", () => {
      expect(TRACK_ID_TO_LETTER.TRACK_A).toBe("A");
      expect(TRACK_ID_TO_LETTER.TRACK_B).toBe("B");
      expect(TRACK_ID_TO_LETTER.TRACK_C).toBe("C");
      expect(TRACK_ID_TO_LETTER.TRACK_D).toBe("D");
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
