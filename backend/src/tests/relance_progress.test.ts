import { buildRelanceProgress } from "../modules/creances/creances.relanceProgress.js";
import type { RelanceTrackStep } from "../constants/relance.js";

const makeSteps = (days: number[]): RelanceTrackStep[] =>
  days.map((d, i) => ({
    stepIndex: i,
    daysSinceCreation: d,
    actionLabel: `ACTION_${i}`,
    actor: i % 2 === 0 ? "BDC" : "ANEP",
  }));

describe("buildRelanceProgress — créance detail timeline (GET /creances/:id)", () => {
  test("a 1-step process renders as the only, current, final step", () => {
    const steps = makeSteps([1]);
    const progress = buildRelanceProgress("ver-1", steps, 0, 5);
    expect(progress.steps).toHaveLength(1);
    expect(progress.steps[0].isCurrent).toBe(true);
    expect(progress.nextStep).toBeNull();
  });

  test("a 4-step process at step 2 computes correct next-step progress", () => {
    // Cumulative days: step 0 = 1, step 1 = 3, step 2 = 30, step 3 = 45.
    const steps = makeSteps([1, 3, 30, 45]);
    const progress = buildRelanceProgress("ver-1", steps, 2, 32);

    expect(progress.steps.map((s) => ({ i: s.stepIndex, completed: s.completed, isCurrent: s.isCurrent }))).toEqual([
      { i: 0, completed: true, isCurrent: false },
      { i: 1, completed: true, isCurrent: false },
      { i: 2, completed: true, isCurrent: true },
      { i: 3, completed: false, isCurrent: false },
    ]);
    expect(progress.nextStep?.stepIndex).toBe(3);
    expect(progress.nextStep?.daysSinceCreation).toBe(45);
    expect(progress.nextStep?.daysRemaining).toBe(13);
    expect(progress.nextStep?.progressPercent).toBeCloseTo((2 / 15) * 100, 10);
  });

  test("an 8-step process at step 5 renders the full timeline", () => {
    const steps = makeSteps([1, 3, 30, 45, 60, 120, 140, 150]);
    const progress = buildRelanceProgress("ver-1", steps, 5, 95);
    expect(progress.steps).toHaveLength(8);
    expect(progress.steps[5].isCurrent).toBe(true);
    expect(progress.nextStep?.stepIndex).toBe(6);
    expect(progress.nextStep?.daysSinceCreation).toBe(140);
    expect(progress.nextStep?.daysRemaining).toBe(45);
  });

  test("nextStep is null at the final step", () => {
    const steps = makeSteps([1, 60, 120, 150]);
    const progress = buildRelanceProgress("ver-1", steps, 3, 200);
    expect(progress.nextStep).toBeNull();
    expect(progress.steps.every((s) => s.completed)).toBe(true);
    expect(progress.steps[3].isCurrent).toBe(true);
  });

  test("defensive clamping — elapsedDays never goes negative", () => {
    const steps = makeSteps([1, 3, 30, 45]);
    const progress = buildRelanceProgress("ver-1", steps, 2, 10);
    expect(progress.nextStep?.progressPercent).toBe(0);
    expect(progress.nextStep?.daysRemaining).toBe(35);
  });

  test("out-of-bounds currentStepIndex does not throw and returns a null nextStep", () => {
    const steps = makeSteps([1, 60, 120, 150]);
    expect(() => buildRelanceProgress("ver-1", steps, 99, 200)).not.toThrow();
    const progress = buildRelanceProgress("ver-1", steps, 99, 200);
    expect(progress.nextStep).toBeNull();
  });
});
