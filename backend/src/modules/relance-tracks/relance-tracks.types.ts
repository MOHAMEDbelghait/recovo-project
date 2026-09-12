import type { ActorType, RelanceActionLabel } from "../../constants/relance.js";

export interface RelanceTrackStepResponse {
  stepIndex: number;
  daysSinceCreation: number;
  actionLabel: RelanceActionLabel;
  actor: ActorType;
}

/**
 * One track's full, static step definition — a direct read-side projection
 * of a recovery-process version's steps. Intended to be fetched once by the
 * frontend and cached indefinitely rather than re-fetched per créance view.
 */
export interface RelanceTrackResponse {
  trackId: string;
  steps: RelanceTrackStepResponse[];
}
