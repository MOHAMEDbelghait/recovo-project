import { buildRelanceProgress } from "../modules/creances/creances.relanceProgress.js";
import { RELANCE_TRACKS } from "../constants/relance.js";
import { RelanceTracksService } from "../modules/relance-tracks/relance-tracks.service.js";

describe("RelanceTracksService.listTracks — GET /relance-tracks reference data", () => {
  test("returns all four tracks with the exact step data from constants/relance.ts", () => {
    const tracks = RelanceTracksService.listTracks();
    expect(tracks.map((t) => t.trackId)).toEqual(["TRACK_A", "TRACK_B", "TRACK_C", "TRACK_D"]);

    for (const track of tracks) {
      expect(track.steps).toEqual(RELANCE_TRACKS[track.trackId]);
    }
  });

  test("Track D (4-step track) round-trips exactly", () => {
    const tracks = RelanceTracksService.listTracks();
    const trackD = tracks.find((t) => t.trackId === "TRACK_D");
    expect(trackD?.steps).toHaveLength(4);
    expect(trackD?.steps).toEqual([
      { stepIndex: 0, daysSinceCreation: 1, actionLabel: "COLLECT_DATA_DES", actor: "BDC" },
      { stepIndex: 1, daysSinceCreation: 60, actionLabel: "REMINDER_LETTER", actor: "ALGERIE_POSTE" },
      { stepIndex: 2, daysSinceCreation: 120, actionLabel: "REFRESH_CONTACT_LIST", actor: "BDC" },
      { stepIndex: 3, daysSinceCreation: 150, actionLabel: "REMINDER_LETTER_1", actor: "ALGERIE_POSTE" },
    ]);
  });
});

describe("buildRelanceProgress — créance detail timeline (GET /creances/:id)", () => {
  describe("Track B, mid-track (step 2 of 0-5, 20 days since creation)", () => {
    // Track B step 2 = 15 days (REMINDER_MAIL_CALL_2), step 3 = 30 days (REMINDER_LETTER).
    // intervalDays = 30 - 15 = 15, elapsedDays = 20 - 15 = 5 → progressPercent = 5/15*100 = 33.33...
    const progress = buildRelanceProgress("TRACK_B", 2, 20);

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
    const maxStepIndex = RELANCE_TRACKS.TRACK_D.length - 1;
    const progress = buildRelanceProgress("TRACK_D", maxStepIndex, 10_000);

    test("nextStep is null at the track's last step", () => {
      expect(progress.nextStep).toBeNull();
    });

    test("all steps up to and including the last are completed, last isCurrent", () => {
      expect(progress.steps.every((s) => s.completed)).toBe(true);
      expect(progress.steps[maxStepIndex].isCurrent).toBe(true);
    });

    test("Track D (4-step track) renders correctly, not just longer tracks", () => {
      expect(progress.steps).toHaveLength(4);
      expect(progress.trackId).toBe("TRACK_D");
    });
  });

  describe("Track D, mid-track — the only reachable sub-30,000 track", () => {
    // Step 1 = 60 days (REMINDER_LETTER), step 2 = 120 days (REFRESH_CONTACT_LIST).
    // 90 days since creation → 30 days elapsed of a 60-day interval → 50%.
    const progress = buildRelanceProgress("TRACK_D", 1, 90);

    test("nextStep is step 2 (REFRESH_CONTACT_LIST) with exact progress", () => {
      expect(progress.nextStep?.stepIndex).toBe(2);
      expect(progress.nextStep?.daysRemaining).toBe(30);
      expect(progress.nextStep?.progressPercent).toBe(50);
    });
  });

  describe("Defensive clamping — elapsedDays never goes negative", () => {
    // daysSinceCreation intentionally before the current step's own threshold
    // (should not happen in normal operation, but must not produce a
    // negative percentage on a clock/data edge case).
    const progress = buildRelanceProgress("TRACK_B", 2, 10);

    test("progressPercent is clamped to 0, not negative", () => {
      expect(progress.nextStep?.progressPercent).toBe(0);
    });

    test("daysRemaining still reflects the real gap to the next threshold", () => {
      expect(progress.nextStep?.daysRemaining).toBe(20);
    });
  });

  describe("currentStepIndex without a matching step on the track (cross-track carryover)", () => {
    // Track D's max index is 3 — an index of 4 can't correspond to any real
    // step (e.g. carried over from a track with more steps). Must not throw
    // or produce NaN; nextStep is simply null.
    test("does not throw and returns a null nextStep", () => {
      expect(() => buildRelanceProgress("TRACK_D", 4, 200)).not.toThrow();
      const progress = buildRelanceProgress("TRACK_D", 4, 200);
      expect(progress.nextStep).toBeNull();
    });
  });
});
