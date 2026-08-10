import { z } from "zod";
import { CREANCE_STATUS, type Creance } from "../../entities/Creance.js";

export const ListCreancesQuerySchema = z.object({
  unassigned: z
    .enum(["true", "false"])
    .optional()
    .transform((val) => (val === "true" ? true : val === "false" ? false : undefined)),
  assignedUserId: z.string().uuid().optional(),
  status: z.enum(CREANCE_STATUS).optional(),
  page: z.coerce
    .number()
    .int()
    .default(1)
    .transform((val) => (val < 1 ? 1 : val)),
  limit: z.coerce
    .number()
    .int()
    .default(20)
    .transform((val) => (val < 1 ? 1 : val > 100 ? 100 : val)),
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

export interface PaginatedCreances {
  items: Creance[];
  page: number;
  limit: number;
  total: number;
}
