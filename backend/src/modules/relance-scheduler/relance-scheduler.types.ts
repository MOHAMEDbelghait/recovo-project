import type { ActorType, RelanceActionLabel } from "../../constants/relance.js";

export interface RelanceVersionCounts {
  /** Créances resolved onto this version and considered during the run. */
  checked: number;
  /** Créances on this version whose relanceStepIndex moved forward. */
  advanced: number;
  /** Name of the parent RecoveryProcess for this version. */
  processName: string;
  /** Version number within the parent RecoveryProcess. */
  versionNumber: number;
}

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
  /** Per-version checked/advanced totals. */
  byVersion: Record<string, RelanceVersionCounts>;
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
  versionId: string;
  fromStepIndex: number;
  toStepIndex: number;
  actionLabel: RelanceActionLabel;
  actor: ActorType;
  daysSinceCreation: number;
  // The whole point of this audit entry: it stands in for the actual send
  // until a real provider is wired up. The string "would have sent" is
  // deliberately literal so the audit trail is unambiguous about nothing
  // being transmitted.
  message: string;
  [key: string]: unknown;
}
