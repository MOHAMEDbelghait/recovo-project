import { z } from "zod";
import { pageSizeSchema } from "../../utils/pagination.js";

export const ListAuditLogsQuerySchema = pageSizeSchema.extend({
  userId: z.string().optional(),
  entity: z.string().optional(),
  action: z.string().optional(),
  from: z.string().date().optional(),
  to: z.string().date().optional(),
});

export type ListAuditLogsQuery = z.infer<typeof ListAuditLogsQuerySchema>;

export const AuditLogIdParamsSchema = z.object({
  id: z.string().uuid(),
});

export type AuditLogIdParams = z.infer<typeof AuditLogIdParamsSchema>;
