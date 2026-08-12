import type { RelanceChannel } from "../../constants/relance.js";

/**
 * Per-stage breakdown of how many créances advanced to that stage during
 * one scheduler run. Stage keys are stringified numbers (1, 2, 3) so the
 * shape is JSON-friendly for the API response.
 */
export type RelanceStageBreakdown = Record<string, number>;

/**
 * Summary returned by runRelanceCheck — same "show real numbers, not just a
 * success flag" pattern used by billing-import's response.
 */
export interface RelanceRunSummary {
  /** Créances actually considered (excluded statuses filtered out). */
  checked: number;
  /** Créances whose relanceStage moved forward. */
  advanced: number;
  /** Créances that threw an error and were skipped (rule 15 bulk pattern). */
  failed: number;
  /** How many of the `advanced` count landed on each stage. */
  byStage: RelanceStageBreakdown;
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
  fromStage: number;
  toStage: number;
  channel: RelanceChannel;
  daysSinceCreation: number;
  // The whole point of this audit entry: it stands in for the actual send
  // step until a real provider is wired up. The string "would have sent" is
  // deliberately literal so the audit trail is unambiguous about nothing
  // being transmitted.
  message: string;
  [key: string]: unknown;
}
