import { z } from "zod";
import { CLIENT_TYPE, type ClientType } from "../../entities/Client.js";
import { type AccountStatus } from "../../entities/Account.js";
import type { CreanceStatus } from "../../entities/Creance.js";
import type { CreanceSummaryItem } from "../../types/creanceSummary.js";
import { pageSizeSchema } from "../../utils/pagination.js";
import { minAmountThresholdSchema, maxAmountThresholdSchema } from "../../constants/amountFilters.js";

export const CLIENT_SORT_FIELDS = ["name", "computedTotal", "wilaya", "createdAt"] as const;
export type ClientSortField = (typeof CLIENT_SORT_FIELDS)[number];

export const ListClientsQuerySchema = pageSizeSchema.extend({
  sortBy: z.enum(CLIENT_SORT_FIELDS).optional(),
  order: z.enum(["asc", "desc"]).optional(),
  search: z.string().transform((val) => val.trim() || undefined).optional(),
  wilaya: z.string().optional(),
  type: z.enum(CLIENT_TYPE).optional(),
  // Preset "amount at least X" facet, filtering on computedTotal (SUM of the
  // client's créance amounts) — see constants/amountFilters.ts for the fixed
  // threshold list shared with GET /creances.
  minAmount: minAmountThresholdSchema,
  maxAmount: maxAmountThresholdSchema,
});

export type ListClientsQuery = z.infer<typeof ListClientsQuerySchema>;

export const ClientIdParamsSchema = z.object({
  id: z.uuid("Client id must be a valid UUID"),
});

export type ClientSummary = {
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
  createdAt: Date;
  updatedAt: Date;
  /** SUM of the client's créance amounts, serialized as a fixed-point string. */
  computedTotal: string;
  /** COUNT of the client's distinct accounts (one per custcode). */
  accountCount: number;
};

/**
 * One account under a client, in the client detail's `accounts[]` summary.
 *
 * `creanceCount` and `total` are computed from the account's créances at query
 * time (never stored — same rationale as `computedTotal`). `status` is the
 * account rollup status derived from its créances' statuses via
 * `ACCOUNT_ROLLUP_STATUS_PRIORITY` — see that constant for the (currently
 * unconfirmed) priority assumption. `null` only when the account has no
 * créances, which doesn't occur for accounts that exist by construction.
 */
export type ClientAccountSummary = {
  id: string;
  custcode: string;
  creanceCount: number;
  /** SUM of this account's créance amounts, serialized as a fixed-point string. */
  total: string;
  /** Account status from the Account entity (not the creance rollup). */
  status: AccountStatus;
};

/**
 * One créance in the client detail's flattened `creances[]` list.
 *
 * Aliased to the canonical `CreanceSummaryItem` so the flattened view stays
 * identical to the account detail's `creances[]` list. `custcode` and
 * `accountId` are sourced from the créance's account.
 */
export type ClientCreanceItem = CreanceSummaryItem;

/**
 * Client detail now carries BOTH an `accounts[]` summary (the UI's "Comptes"
 * section) AND a flattened `creances[]` list (the UI's "Toutes les créances"
 * section). Both views are used on the same page — this is not redundant.
 *
 * `computedTotal` stays exactly as before: SUM across ALL of the client's
 * créances (via all its accounts), computed at query time, never cached.
 */
export type ClientDetail = Omit<ClientSummary, "accountCount"> & {
  accounts: ClientAccountSummary[];
  creances: ClientCreanceItem[];
};

export type PaginatedClients = {
  items: ClientSummary[];
  page: number;
  limit: number;
  total: number;
};
