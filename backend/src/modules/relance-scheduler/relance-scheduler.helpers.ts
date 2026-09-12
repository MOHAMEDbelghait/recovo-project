/**
 * Pure helpers for the relance scheduler — exported separately from the
 * service so the tests can exercise the threshold/lookup logic without a
 * database.
 */
import type { RelanceTrackStep } from "../../constants/relance.js";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Days elapsed between a créance's createdAt and a reference instant,
 * floored to a whole day. Anchored on createdAt, not Cust_Deact_Date (see
 * constants/relance.ts) — shared by the scheduler (which advances
 * relanceStepIndex) and any read-side consumer that needs the same aging
 * calculation (e.g. relance timeline progress), so the two never drift
 * apart (rule 32 — defined once).
 */
export const daysSince = (createdAt: Date, now: Date): number =>
  Math.floor((now.getTime() - createdAt.getTime()) / MS_PER_DAY);

/**
 * Given an ordered list of steps and days since a créance's createdAt, return
 * the highest step in the sequence whose threshold has been crossed, or null
 * if none.
 */
export const computeTargetStep = (
  steps: readonly RelanceTrackStep[],
  daysSinceCreation: number,
): RelanceTrackStep | null => {
  let target: RelanceTrackStep | null = null;
  for (const step of steps) {
    if (daysSinceCreation >= step.daysSinceCreation) {
      target = step;
    }
  }
  return target;
};
