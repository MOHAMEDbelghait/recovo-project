/**
 * Pure helpers for the relance scheduler — exported separately from the
 * service so the tests can exercise the threshold/lookup logic without a
 * database.
 */
import { RELANCE_TRACKS, type RelanceTrackStep, type TrackId } from "../../constants/relance.js";
import type { TrackLetter } from "./relance-scheduler.types.js";

// Maps the internal TrackId used by constants/relance.ts to the short letter
// keys the API response's byTrack breakdown uses (rule 32 — defined once).
export const TRACK_ID_TO_LETTER: Record<TrackId, TrackLetter> = {
  TRACK_A: "A",
  TRACK_B: "B",
  TRACK_C: "C",
  TRACK_D: "D",
};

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
 * Given a track and days since a créance's createdAt, return the highest
 * step in that track's ordered sequence whose threshold has been crossed,
 * or null if none.
 */
export const computeTargetStep = (
  track: TrackId,
  daysSinceCreation: number,
): RelanceTrackStep | null => {
  let target: RelanceTrackStep | null = null;
  for (const step of RELANCE_TRACKS[track]) {
    if (daysSinceCreation >= step.daysSinceCreation) {
      target = step;
    }
  }
  return target;
};
