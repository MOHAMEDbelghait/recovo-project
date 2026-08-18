import type { ActorType, RelanceActionLabel, TrackId } from "../../constants/relance.js";

export interface RelanceTrackStepResponse {
  stepIndex: number;
  daysSinceCreation: number;
  actionLabel: RelanceActionLabel;
  actor: ActorType;
}

/**
 * One track's full, static step definition — a direct read-side projection
 * of `RELANCE_TRACKS[trackId]` (constants/relance.ts). Intended to be
 * fetched once by the frontend and cached indefinitely rather than
 * re-fetched per créance view.
 */
export interface RelanceTrackResponse {
  trackId: TrackId;
  steps: RelanceTrackStepResponse[];
}
