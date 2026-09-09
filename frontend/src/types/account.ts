import type { ClientType } from "@/types/client";
import type { CreanceStatus } from "@/types/creance";

export const ACCOUNT_STATUS = ["ACTIVE", "ACTIVE_WITH_DEBTS", "DEACTIVATED"] as const;
export type AccountStatus = (typeof ACCOUNT_STATUS)[number];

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
  relanceTrackId: import("@/types/creance").RelanceTrackId;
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
  status: AccountStatus;
  creanceRollupStatus: CreanceStatus | null;
  client: { id: string; type: ClientType; displayName: string };
  creances: AccountCreanceItem[];
}
