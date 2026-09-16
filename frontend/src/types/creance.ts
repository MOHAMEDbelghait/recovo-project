/** Mirrors backend/src/entities/Creance.ts. */
export const CREANCE_STATUS = [
  "PENDING",
  "IN_PROGRESS",
  "PROMISED",
  "PAID",
  "DISPUTED",
  "LEGAL",
  "UNRECOVERED",
  "WRITTEN_OFF",
] as const;

export type CreanceStatus = (typeof CREANCE_STATUS)[number];

export const WRITE_OFF_REASONS = [
  "NO_CONTACT_OR_FILES",
  "DECEASED",
  "SIM_TEST",
  "CONFIRMED_FRAUD",
  "MISSING_DOCUMENTATION",
  "FULLY_ESCALATED_NO_PAYMENT",
] as const;

export type WriteOffReason = (typeof WRITE_OFF_REASONS)[number];

export type RelanceTrackId = "TRACK_A" | "TRACK_B" | "TRACK_C" | "TRACK_D";
export type RelanceActor = "BDC" | "ANEP" | "ALGERIE_POSTE" | "COLLECTION_AGENCY" | "LAWYER";
/** Step action label as a displayable string (legacy key or action type display name). */
export type RelanceActionLabel = string;

export interface RelanceProgressStep {
  stepIndex: number;
  daysSinceCreation: number;
  actionLabel: RelanceActionLabel;
  actor: RelanceActor | null;
  completed: boolean;
  isCurrent: boolean;
}

export interface RelanceProgress {
  /** New canonical identifier: the recovery-process version driving this timeline. */
  versionId: string;
  /** Derived legacy track identifier for backwards-compatible UI rendering. */
  trackId?: RelanceTrackId;
  daysSinceCreation: number;
  currentStepIndex: number;
  steps: RelanceProgressStep[];
  nextStep: (Omit<RelanceProgressStep, "completed" | "isCurrent"> & {
    daysRemaining: number;
    progressPercent: number;
  }) | null;
}

export interface CreanceClientRef {
  id: string;
  displayName: string;
}

export interface CreanceAccountRef {
  id: string;
  custcode: string;
  client: CreanceClientRef;
}

export interface RecoveryProcessRef {
  id: string;
  name: string;
  versionId: string;
  versionNumber: number;
}

/** Row shape returned by GET /api/creances (rule: matches CreanceFull in openapi.yaml). */
export interface CreanceFull {
  id: string;
  accountId: string;
  account: CreanceAccountRef;
  assignedUserId: string | null;
  amount: string;
  originalTotal: string;
  paidAmount: string;
  remainingAmount: string;
  unpaidInvoiceCount: number;
  engagedAmount: string;
  cardNum: string | null;
  reference: string | null;
  blacklistReason: string | null;
  writeOffReason: WriteOffReason | null;
  writeOffAt: string | null;
  status: CreanceStatus;
  lastSyncedAt: string;
  createdAt: string;
  updatedAt: string;
  relanceStepIndex?: number;
  /** Canonical recovery-process version id. */
  recoveryProcessVersionId: string;
  /** Authoritative recovery process reference. Replaces relanceTrackId. */
  recoveryProcess: RecoveryProcessRef | null;
  /** Derived legacy track id for backwards-compatible rendering. */
  relanceTrackId: RelanceTrackId | null;
}

export type CreanceDetail = CreanceFull & { relanceProgress: RelanceProgress };

export interface RelanceTrack {
  trackId: RelanceTrackId;
  steps: Array<Omit<RelanceProgressStep, "completed" | "isCurrent">>;
}
