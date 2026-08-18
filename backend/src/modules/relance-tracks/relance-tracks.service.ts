import { RELANCE_TRACKS, TRACK_IDS } from "../../constants/relance.js";
import type { RelanceTrackResponse } from "./relance-tracks.types.js";

/**
 * Pure static reference data — no créance-specific info, no DB access.
 * Straight projection of RELANCE_TRACKS (constants/relance.ts) for all four
 * tracks, so a frontend can render a relance timeline without having to
 * duplicate the step definitions.
 */
const listTracks = (): RelanceTrackResponse[] =>
  TRACK_IDS.map((trackId) => ({
    trackId,
    steps: RELANCE_TRACKS[trackId].map((step) => ({ ...step })),
  }));

export const RelanceTracksService = {
  listTracks,
};
