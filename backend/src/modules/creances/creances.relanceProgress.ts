/**
 * Pure helper for the créance detail endpoint's relanceProgress timeline —
 * no DB access, so it can be unit-tested directly against known
 * (trackId, currentStepIndex, daysSinceCreation) inputs.
 */
import { RELANCE_TRACKS, type TrackId } from "../../constants/relance.js";
import type { RelanceProgress } from "./creances.types.js";

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

/**
 * Builds the read-side timeline for a créance's current track: which steps
 * are completed/current, and — when there's a next step — how far along the
 * créance is toward it, time-wise.
 *
 * `currentStepIndex` may not correspond to any real step on `trackId` (a
 * créance's relanceStepIndex carries no cross-track continuity when its
 * track changes — see Creance.ts). When that happens there is no valid
 * step to anchor an interval on, so `nextStep` is `null` rather than
 * throwing or producing NaN.
 */
export const buildRelanceProgress = (
  trackId: TrackId,
  currentStepIndex: number,
  daysSinceCreation: number,
): RelanceProgress => {
  const trackSteps = RELANCE_TRACKS[trackId];

  const steps = trackSteps.map((step) => ({
    ...step,
    completed: step.stepIndex <= currentStepIndex,
    isCurrent: step.stepIndex === currentStepIndex,
  }));

  const currentStep = trackSteps.find((step) => step.stepIndex === currentStepIndex);
  const nextTrackStep = trackSteps.find((step) => step.stepIndex === currentStepIndex + 1);

  if (!currentStep || !nextTrackStep) {
    return { trackId, daysSinceCreation, currentStepIndex, steps, nextStep: null };
  }

  const intervalDays = nextTrackStep.daysSinceCreation - currentStep.daysSinceCreation;
  const elapsedDays = Math.max(daysSinceCreation - currentStep.daysSinceCreation, 0);
  const progressPercent = clamp((elapsedDays / intervalDays) * 100, 0, 100);
  const daysRemaining = Math.max(nextTrackStep.daysSinceCreation - daysSinceCreation, 0);

  return {
    trackId,
    daysSinceCreation,
    currentStepIndex,
    steps,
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
