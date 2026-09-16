import type { ClientType } from "@/types/client";
import type { CreanceStatus, RecoveryProcessRef } from "@/types/creance";

export interface AccountCreanceItem {
  id: string;
  accountId: string;
  amount: string;
  originalTotal: string;
  paidAmount: string;
  remainingAmount: string;
  unpaidInvoiceCount: number;
  engagedAmount: string;
  cardNum: string | null;
  reference: string | null;
  blacklistReason: string | null;
  status: CreanceStatus;
  assignedUserId: string | null;
  relanceStepIndex: number;
  recoveryProcessVersionId: string;
  recoveryProcess: RecoveryProcessRef | null;
  relanceTrackId: import("@/types/creance").RelanceTrackId | null;
  lastSyncedAt: string;
  createdAt: string;
}

export interface AccountDetail {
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
  createdAt: string;
  updatedAt: string;
  computedTotal: string;
  confirmedPaymentTotal: string;
  remainingAmount: string;
  creanceCount: number;
  creanceRollupStatus: CreanceStatus | null;
  client: { id: string; type: ClientType; displayName: string };
  creances: AccountCreanceItem[];
}
