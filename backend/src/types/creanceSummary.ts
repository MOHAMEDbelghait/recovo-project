import type { CreanceStatus } from "../entities/Creance.js";
import type { CreanceAmountBreakdown } from "../utils/creanceAmounts.js";

/**
 * Canonical reference to the RecoveryProcess / RecoveryProcessVersion that
 * drives a pinned créance. Exposed by list/detail/account/client endpoints so
 * the UI can display "Track A", "Track B", etc. from the authoritative
 * RecoveryProcess.name rather than the deprecated relanceTrackId.
 */
export interface RecoveryProcessRef {
  id: string;
  name: string;
  versionId: string;
  versionNumber: number;
}

/**
 * The canonical reduced créance projection shared by:
 *
 *   - `GET /accounts/{id}` → `AccountDetail.creances[]`
 *   - `GET /clients/{id}`  → `ClientDetail.creances[]`
 *
 * Keeping this in one place guarantees the two detail endpoints cannot drift
 * on field names or serialization. Decimal amounts are rendered as fixed-point
 * strings (rule 19). `createdAt` is included because it anchors the relance
 * timeline and is useful to consumers.
 */
export type CreanceSummaryItem = {
  id: string;
  accountId: string;
  custcode: string;
  amount: string;
  unpaidInvoiceCount: number;
  engagedAmount: string;
  cardNum: string | null;
  reference: string | null;
  blacklistReason: string | null;
  status: CreanceStatus;
  assignedUserId: string | null;
  lastSyncedAt: Date;
  createdAt: Date;
  /** Authoritative recovery process reference for this créance. */
  recoveryProcess: RecoveryProcessRef | null;
} & CreanceAmountBreakdown;
