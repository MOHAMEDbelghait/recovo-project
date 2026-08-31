import type { CreanceAccountRef, CreanceFull } from "@/types/creance";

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
  accountCount: number;
}

export interface ClientAccountSummary {
  id: string;
  custcode: string;
  creanceCount: number;
  total: string;
  status: import("@/types/creance").CreanceStatus | null;
}

export interface ClientCreanceItem extends Omit<CreanceFull, "account" | "accountId" | "clientId" | "client" | "custcode"> {
  account: CreanceAccountRef;
}

export type ClientDetail = Omit<ClientSummary, "accountCount"> & {
  accounts: ClientAccountSummary[];
  creances: ClientCreanceItem[];
};
