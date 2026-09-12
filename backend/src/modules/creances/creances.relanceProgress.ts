/**
 * Pure helper for the créance detail endpoint's relanceProgress timeline —
 * no DB access, so it can be unit-tested directly against known
 * (steps, currentStepIndex, daysSinceCreation) inputs.
 */
import type { RelanceProgress } from "./creances.types.js";
import type { RelanceTrackStep } from "../../constants/relance.js";

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

/**
 * Builds the read-side timeline for a créance's current version: which steps
 * are completed/current, and — when there's a next step — how far along the
 * créance is toward it, time-wise.
 *
 * `currentStepIndex` may not correspond to any real step on the version for
 * legacy rows whose step predates the backfilled version. In that case there is
 * no valid step to anchor an interval on, so `nextStep` is `null` rather than
 * throwing or producing NaN.
 */
export const buildRelanceProgress = (
  versionId: string,
  steps: readonly RelanceTrackStep[],
  currentStepIndex: number,
  daysSinceCreation: number,
): RelanceProgress => {
  const trackSteps = steps;

  const mappedSteps = trackSteps.map((step) => ({
    ...step,
    completed: step.stepIndex <= currentStepIndex,
    isCurrent: step.stepIndex === currentStepIndex,
  }));

  const currentStep = trackSteps.find((step) => step.stepIndex === currentStepIndex);
  const nextTrackStep = trackSteps.find((step) => step.stepIndex === currentStepIndex + 1);

  if (!currentStep || !nextTrackStep) {
    return { versionId, daysSinceCreation, currentStepIndex, steps: mappedSteps, nextStep: null };
  }

  const intervalDays = nextTrackStep.daysSinceCreation - currentStep.daysSinceCreation;
  const elapsedDays = Math.max(daysSinceCreation - currentStep.daysSinceCreation, 0);
  const progressPercent = clamp((elapsedDays / intervalDays) * 100, 0, 100);
  const daysRemaining = Math.max(nextTrackStep.daysSinceCreation - daysSinceCreation, 0);

  return {
    versionId,
    daysSinceCreation,
    currentStepIndex,
    steps: mappedSteps,
    nextStep: {
      stepIndex: nextTrackStep.stepIndex,
      daysSinceCreation: nextTrackStep.daysSinceCreation,
      actionLabel: nextTrackStep.actionLabel,
      actor: nextTrackStep.actor,
      daysRemaining,
      progressPercent,
    },
  };
};
