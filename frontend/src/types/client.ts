import type { CreanceStatus, RecoveryProcessRef } from "@/types/creance";

/** Mirrors backend/src/entities/Client.ts. */
export type ClientType = "INDIVIDUAL" | "ORGANIZATION";

export interface ClientSummary {
  id: string;
  type: ClientType;
  lastName: string | null;
  firstName: string | null;
  organizationName: string | null;
  contactName: string | null;
  nameField1: string | null;
  nameField2: string | null;
  registryNumber: string | null;
  wilaya: string | null;
  address: string | null;
  createdAt: string;
  updatedAt: string;
  /** SUM of the client's créance amounts, as a fixed-point decimal string. */
  computedTotal: string;
  /** COUNT of the client's distinct accounts (one per custcode). */
  accountCount: number;
}

export interface ClientAccountSummary {
  id: string;
  custcode: string;
  creanceCount: number;
  /** SUM of this account's créance amounts, as a fixed-point decimal string. */
  total: string;
}

export interface ClientCreanceItem {
  id: string;
  accountId: string;
  custcode: string;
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
  recoveryProcess: RecoveryProcessRef | null;
  lastSyncedAt: string;
  createdAt: string;
}

export type ClientDetail = Omit<ClientSummary, "accountCount"> & {
  accounts: ClientAccountSummary[];
  creances: ClientCreanceItem[];
};
