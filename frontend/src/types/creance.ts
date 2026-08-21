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
export type RelanceActionLabel =
  | "COLLECT_DATA_DES"
  | "REMINDER_MAIL_CALL"
  | "REMINDER_MAIL_CALL_2"
  | "REMINDER_LETTER"
  | "REMINDER_LETTER_1"
  | "REMINDER_LETTER_2"
  | "REMINDER_SMS"
  | "REMINDER_SMS_2"
  | "INITIATE_AMICABLE_RECOVERY"
  | "REFRESH_CONTACT_LIST"
  | "NOTICE_SERVED_BY_BAILIFF"
  | "LEGAL_ACTION";

export interface RelanceProgressStep {
  stepIndex: number;
  daysSinceCreation: number;
  actionLabel: RelanceActionLabel;
  actor: RelanceActor;
  completed: boolean;
  isCurrent: boolean;
}

export interface RelanceProgress {
  trackId: RelanceTrackId;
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
  type: "INDIVIDUAL" | "ORGANIZATION";
  displayName: string;
  lastName: string | null;
  firstName: string | null;
  organizationName: string | null;
  contactName: string | null;
  nameField1: string | null;
  nameField2: string | null;
  registryNumber: string | null;
  wilaya: string | null;
  address: string | null;
  birthdate: string | null;
}

export interface CreanceAccountRef {
  id: string;
  custcode: string;
  commercialCode: string | null;
  csGroup: string | null;
  accountActiveDate: string | null;
  accountSnapshotDeactDate: string | null;
  totalFactureRaw: string | null;
  totalFactureDp: string | null;
  totalFactureCo: string | null;
  paidInvoiceCount: number | null;
  totalGcRaw: string | null;
  client: CreanceClientRef;
}

/** Row shape returned by GET /api/creances (rule: matches CreanceFull in openapi.yaml). */
export interface CreanceFull {
  id: string;
  accountId?: string;
  account?: CreanceAccountRef;
  /** Legacy dev-mock fields retained until the mock fallback is removed. */
  clientId?: string;
  client?: Pick<CreanceClientRef, "id" | "displayName">;
  assignedUserId: string | null;
  custcode?: string;
  amount: string;
  unpaidInvoiceCount: number;
  engagedAmount: string;
  cardNum: string | null;
  blacklistReason: string | null;
  writeOffReason: WriteOffReason | null;
  status: CreanceStatus;
  reference?: string | null;
  lastSyncedAt: string;
  createdAt: string;
  updatedAt: string;
  relanceStepIndex?: number;
  resolvedTrackId: RelanceTrackId;
}

export type CreanceDetail = CreanceFull & { relanceProgress: RelanceProgress };

export interface RelanceTrack {
  trackId: RelanceTrackId;
  steps: Array<Omit<RelanceProgressStep, "completed" | "isCurrent">>;
}
