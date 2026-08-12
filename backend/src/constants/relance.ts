// Relance (reminder) stage thresholds — the only place these numbers live
// (rule 32). Aging is anchored on Creance.createdAt, NOT Cust_Deact_Date:
// the latter is a constant snapshot date across every source row and was
// deliberately never imported, so "days since creation" is a known
// approximation of "days since the invoice became overdue" — never treat
// it as more precise than that in naming, comments, or docs.

export type RelanceChannel = "SMS" | "EMAIL" | "CALL_DUE";

export interface RelanceStage {
  stage: number;
  daysSinceCreation: number;
  channel: RelanceChannel;
}

// Ordered ascending by daysSinceCreation so the scheduler can pick the
// highest threshold already crossed. CALL_DUE is NOT an automated send —
// it means "a collector should call," surfaced via the audit log / créance
// state, never auto-dialed.
export const RELANCE_STAGES: readonly RelanceStage[] = [
  { stage: 1, daysSinceCreation: 7, channel: "SMS" },
  { stage: 2, daysSinceCreation: 30, channel: "EMAIL" },
  { stage: 3, daysSinceCreation: 60, channel: "CALL_DUE" },
] as const;

// Créance statuses that are resolved or escalated past the point where a
// reminder makes sense — the scheduler skips these entirely.
export const RELANCE_EXCLUDED_STATUSES = [
  "PAID",
  "DISPUTED",
  "LEGAL",
  "UNRECOVERED",
] as const;
