/** Mirrors backend/src/entities/Creance.ts. */
export const CREANCE_STATUS = [
  "PENDING",
  "IN_PROGRESS",
  "PROMISED",
  "PAID",
  "DISPUTED",
  "LEGAL",
  "UNRECOVERED",
] as const;

export type CreanceStatus = (typeof CREANCE_STATUS)[number];

export interface CreanceClientRef {
  id: string;
  displayName: string;
}

/** Row shape returned by GET /api/creances (rule: matches CreanceFull in openapi.yaml). */
export interface CreanceFull {
  id: string;
  clientId: string;
  client: CreanceClientRef;
  assignedUserId: string | null;
  custcode: string;
  amount: string;
  unpaidInvoiceCount: number;
  engagedAmount: string;
  cardNum: string | null;
  blacklistReason: string | null;
  status: CreanceStatus;
  lastSyncedAt: string;
  createdAt: string;
  updatedAt: string;
}
