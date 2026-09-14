import { resolveRecoveryStepTransition } from "../modules/relance-scheduler/relance-step-transition.js";

const now = new Date("2026-01-10T00:00:00Z");

describe("recovery step transitions", () => {
  test("allowAdvance=false keeps the current step and resets its retry due time", () => {
    expect(resolveRecoveryStepTransition(1, 3, false, now)).toEqual({
      relanceStepIndex: 1,
      relanceStepUpdatedAt: now,
      advanced: false,
      completed: false,
    });
  });

  test("allowAdvance=true advances exactly one non-final step", () => {
    expect(resolveRecoveryStepTransition(1, 3, true, now)).toEqual({
      relanceStepIndex: 2,
      relanceStepUpdatedAt: now,
      advanced: true,
      completed: false,
    });
  });

  test("the final step advances to the stable completion sentinel without wrapping", () => {
    expect(resolveRecoveryStepTransition(2, 3, true, now)).toEqual({
      relanceStepIndex: 3,
      relanceStepUpdatedAt: now,
      advanced: true,
      completed: true,
    });
  });

  test("a completed index has no current step and remains stable on later scheduler runs", () => {
    const steps = [{ stepIndex: 0 }, { stepIndex: 1 }, { stepIndex: 2 }];
    const completed = resolveRecoveryStepTransition(2, steps.length, true, now);
    expect(steps[completed.relanceStepIndex]).toBeUndefined();
    expect(completed.relanceStepIndex).not.toBe(0);
  });
});
