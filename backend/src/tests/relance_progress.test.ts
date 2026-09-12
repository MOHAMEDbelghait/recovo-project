import { buildRelanceProgress } from "../modules/creances/creances.relanceProgress.js";
import { DEFAULT_RECOVERY_VERSION_STEPS, DEFAULT_RECOVERY_VERSION_ORDER } from "../constants/defaultRecoveryProcess.js";
import type { RelanceTrackStep } from "../constants/relance.js";

const trackBSteps = DEFAULT_RECOVERY_VERSION_STEPS[DEFAULT_RECOVERY_VERSION_ORDER[1]] as RelanceTrackStep[];
const trackDSteps = DEFAULT_RECOVERY_VERSION_STEPS[DEFAULT_RECOVERY_VERSION_ORDER[3]] as RelanceTrackStep[];

describe("buildRelanceProgress — créance detail timeline (GET /creances/:id)", () => {
  describe("Track B, mid-track (step 2 of 0-5, 20 days since creation)", () => {
    // Track B step 2 = 15 days (REMINDER_MAIL_CALL_2), step 3 = 30 days (REMINDER_LETTER).
    // intervalDays = 30 - 15 = 15, elapsedDays = 20 - 15 = 5 → progressPercent = 5/15*100 = 33.33...
    const versionId = DEFAULT_RECOVERY_VERSION_ORDER[1];
    const progress = buildRelanceProgress(versionId, trackBSteps, 2, 20);

    test("completed/isCurrent flags are correct for every step", () => {
      expect(progress.steps.map((s) => ({ i: s.stepIndex, completed: s.completed, isCurrent: s.isCurrent }))).toEqual([
        { i: 0, completed: true, isCurrent: false },
        { i: 1, completed: true, isCurrent: false },
        { i: 2, completed: true, isCurrent: true },
        { i: 3, completed: false, isCurrent: false },
        { i: 4, completed: false, isCurrent: false },
        { i: 5, completed: false, isCurrent: false },
      ]);
    });

    test("nextStep points to step 3 (REMINDER_LETTER)", () => {
      expect(progress.nextStep?.stepIndex).toBe(3);
      expect(progress.nextStep?.actionLabel).toBe("REMINDER_LETTER");
      expect(progress.nextStep?.daysSinceCreation).toBe(30);
    });

    test("daysRemaining is exact: 30 - 20 = 10", () => {
      expect(progress.nextStep?.daysRemaining).toBe(10);
    });

    test("progressPercent is exact: (20-15)/(30-15)*100 = 33.33...", () => {
      expect(progress.nextStep?.progressPercent).toBeCloseTo((5 / 15) * 100, 10);
    });
  });

  describe("Track D, at the final step (defensive: no throw, no NaN)", () => {
    const versionId = DEFAULT_RECOVERY_VERSION_ORDER[3];
    const maxStepIndex = trackDSteps.length - 1;
    const progress = buildRelanceProgress(versionId, trackDSteps, maxStepIndex, 10_000);

    test("nextStep is null at the track's last step", () => {
      expect(progress.nextStep).toBeNull();
    });

    test("all steps up to and including the last are completed, last isCurrent", () => {
      expect(progress.steps.every((s) => s.completed)).toBe(true);
      expect(progress.steps[maxStepIndex].isCurrent).toBe(true);
    });

    test("Track D (4-step track) renders correctly, not just longer tracks", () => {
      expect(progress.steps).toHaveLength(4);
      expect(progress.versionId).toBe(versionId);
    });
  });

  describe("Track D, mid-track — the only reachable sub-30,000 track", () => {
    const versionId = DEFAULT_RECOVERY_VERSION_ORDER[3];
    // Step 1 = 60 days (REMINDER_LETTER), step 2 = 120 days (REFRESH_CONTACT_LIST).
    // 90 days since creation → 30 days elapsed of a 60-day interval → 50%.
    const progress = buildRelanceProgress(versionId, trackDSteps, 1, 90);

    test("nextStep is step 2 (REFRESH_CONTACT_LIST) with exact progress", () => {
      expect(progress.nextStep?.stepIndex).toBe(2);
      expect(progress.nextStep?.daysRemaining).toBe(30);
      expect(progress.nextStep?.progressPercent).toBe(50);
    });
  });

  describe("Defensive clamping — elapsedDays never goes negative", () => {
    const versionId = DEFAULT_RECOVERY_VERSION_ORDER[1];
    // daysSinceCreation intentionally before the current step's own threshold
    // (should not happen in normal operation, but must not produce a
    // negative percentage on a clock/data edge case).
    const progress = buildRelanceProgress(versionId, trackBSteps, 2, 10);

    test("progressPercent is clamped to 0, not negative", () => {
      expect(progress.nextStep?.progressPercent).toBe(0);
    });

    test("daysRemaining still reflects the real gap to the next threshold", () => {
      expect(progress.nextStep?.daysRemaining).toBe(20);
    });
  });

  describe("legacy currentStepIndex without a matching step on the backfilled track", () => {
    const versionId = DEFAULT_RECOVERY_VERSION_ORDER[3];
    // Track D's max index is 3 — a migrated legacy index of 4 cannot
    // correspond to a real step. Must not throw
    // or produce NaN; nextStep is simply null.
    test("does not throw and returns a null nextStep", () => {
      expect(() => buildRelanceProgress(versionId, trackDSteps, 4, 200)).not.toThrow();
      const progress = buildRelanceProgress(versionId, trackDSteps, 4, 200);
      expect(progress.nextStep).toBeNull();
    });
  });
});
