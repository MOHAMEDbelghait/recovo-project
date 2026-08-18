import { z } from "zod";
import { CLIENT_TYPE } from "../../entities/Client.js";
import { CREANCE_STATUS, type Creance } from "../../entities/Creance.js";
import { pageSizeSchema } from "../../utils/pagination.js";

export const CREANCE_SORT_FIELDS = ["amount", "lastSyncedAt", "custcode", "createdAt"] as const;
export type CreanceSortField = (typeof CREANCE_SORT_FIELDS)[number];

export const ListCreancesQuerySchema = pageSizeSchema.extend({
  unassigned: z
    .enum(["true", "false"])
    .optional()
    .transform((val) => (val === "true" ? true : val === "false" ? false : undefined)),
  assignedUserId: z.string().uuid().optional(),
  status: z.enum(CREANCE_STATUS).optional(),
  sortBy: z.enum(CREANCE_SORT_FIELDS).optional(),
  order: z.enum(["asc", "desc"]).optional(),
  wilaya: z.string().optional(),
  type: z.enum(CLIENT_TYPE).optional(),
  minAmount: z.coerce.number().positive().optional(),
});

export type ListCreancesQuery = z.infer<typeof ListCreancesQuerySchema>;

export const AssignCreanceSchema = z.object({
  assignedUserId: z.string().uuid(),
});

export type AssignCreanceInput = z.infer<typeof AssignCreanceSchema>;

export const CreanceIdParamsSchema = z.object({
  id: z.string().uuid(),
});

export type CreanceIdParams = z.infer<typeof CreanceIdParamsSchema>;

export const UpdateCreanceSchema = z.object({
  status: z.enum(CREANCE_STATUS).optional(),
  blacklistReason: z.string().max(500).nullable().optional(),
});

export type UpdateCreanceInput = z.infer<typeof UpdateCreanceSchema>;

// No fixed upper bound here — the valid range depends on which track
// currently applies to the target créance (Track A has 8 steps, Track D has
// 4), which can only be resolved once the créance itself is loaded. The
// service validates the upper bound against the créance's current track.
export const SetRelanceStepSchema = z.object({
  relanceStepIndex: z.number().int().min(0),
});

export type SetRelanceStepInput = z.infer<typeof SetRelanceStepSchema>;

export const ExportCreancesQuerySchema = ListCreancesQuerySchema.extend({
  format: z.enum(["csv", "xlsx"]),
});

export type ExportCreancesQuery = z.infer<typeof ExportCreancesQuerySchema>;

/**
 * Deliberately minimal embed — just enough for a frontend group header
 * (Stripe expand-style), not a substitute for GET /clients/:id.
 */
export interface CreanceClientRef {
  id: string;
  displayName: string;
}

/**
 * Minimal account reference embedded on each créance list/detail item.
 *
 * `custcode` is included so the créance list/detail views can show the UI's
 * "COMPTE" column/link without a second round trip. Just id + custcode — not
 * the account's full raw billing fields (those live on GET /accounts/:id).
 *
 * DESIGN CHOICE (noted for prompt 5's OpenAPI documentation): the client
 * reference is nested UNDER the account (`account.client`), mirroring the
 * actual entity graph (Creance → Account → Client) rather than flattened
 * alongside the account. This keeps the response shape honest about the
 * 3-tier model and means a future account-without-client edge case wouldn't
 * need a shape change. Consumers read `creance.account.custcode` for the
 * "COMPTE" column and `creance.account.client.displayName` for the group
 * header.
 */
export interface CreanceAccountRef {
  id: string;
  custcode: string;
  client: CreanceClientRef;
}

/**
 * A créance as returned by the list/detail endpoints.
 *
 * `client` is no longer a direct Creance relation (it's nested under `account`
 * after the 3-tier restructure), so the old `Omit<Creance, "client" | ...>`
 * is replaced with an explicit pick of Creance's own fields plus the embedded
 * `account` reference (which itself embeds the client reference).
 *
 * `amount` and `engagedAmount` are serialized as fixed-point strings (rule 19
 * — decimal columns come back as Decimal instances via the transformer and are
 * stringified to avoid floating-point precision loss in the JSON response).
 */
export type CreanceListItem = Omit<
  Creance,
  "account" | "assignedUser" | "amount" | "engagedAmount"
> & {
  amount: string;
  engagedAmount: string;
  account: CreanceAccountRef;
};

export interface PaginatedCreances {
  items: CreanceListItem[];
  page: number;
  limit: number;
  total: number;
}
