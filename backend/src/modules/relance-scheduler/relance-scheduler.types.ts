import type { ActorType, RelanceActionLabel, TrackId } from "../../constants/relance.js";

/** Short key for each track in the API response's byTrack breakdown. */
export type TrackLetter = "A" | "B" | "C" | "D";

export interface RelanceTrackCounts {
  /** Créances resolved onto this track and considered during the run. */
  checked: number;
  /** Créances on this track whose relanceStepIndex moved forward. */
  advanced: number;
}

/**
 * Per-track breakdown of how many créances were checked/advanced during one
 * scheduler run. Replaces the old byStage breakdown — step numbers mean
 * different things on different tracks, so a step-keyed breakdown no longer
 * makes sense.
 */
export type RelanceTrackBreakdown = Record<TrackLetter, RelanceTrackCounts>;

/**
 * Summary returned by runRelanceCheck — same "show real numbers, not just a
 * success flag" pattern used by billing-import's response.
 */
export interface RelanceRunSummary {
  /** Créances actually considered (excluded statuses filtered out). */
  checked: number;
  /** Créances whose relanceStepIndex moved forward. */
  advanced: number;
  /** Créances that threw an error and were skipped (rule 15 bulk pattern). */
  failed: number;
  /** Per-track checked/advanced totals. */
  byTrack: RelanceTrackBreakdown;
}

/**
 * Request metadata for the audit trail — passed as plain data so the
 * service never touches req/res (rule 3). When the scheduler runs from the
 * cron job (no HTTP request), all fields are null.
 */
export interface RelanceActor {
  userId: string | null;
  username: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}

export interface RelanceAuditPayload {
  track: TrackId;
  fromStepIndex: number;
  toStepIndex: number;
  actionLabel: RelanceActionLabel;
  actor: ActorType;
  daysSinceCreation: number;
  // The whole point of this audit entry: it stands in for the actual send
  // step until a real provider is wired up. The string "would have sent" is
  // deliberately literal so the audit trail is unambiguous about nothing
  // being transmitted.
  message: string;
  [key: string]: unknown;
}
