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

export type CreanceListItem = Omit<Creance, "client" | "assignedUser"> & {
  client: CreanceClientRef;
};

export interface PaginatedCreances {
  items: CreanceListItem[];
  page: number;
  limit: number;
  total: number;
}
