import { z } from "zod";
import { INTERACTION_TYPE } from "../../entities/Interaction.js";
import { pageSizeSchema } from "../../utils/pagination.js";

export const CreateInteractionSchema = z.object({
  type: z.enum(INTERACTION_TYPE),
  notes: z.string().min(1, "notes is required").max(2000),
  // Decimal amounts arrive as strings to avoid floating-point precision loss (rule 19).
  // Both must be present together to trigger the PROMISED side-effect.
  promisedAmount: z.string().optional(),
  promisedDate: z.string().date("promisedDate must be a date (YYYY-MM-DD)").optional(),
});

export type CreateInteractionInput = z.infer<typeof CreateInteractionSchema>;

export const ListInteractionsQuerySchema = pageSizeSchema;
export type ListInteractionsQuery = z.infer<typeof ListInteractionsQuerySchema>;

export const CreanceParamsSchema = z.object({
  creanceId: z.string().uuid("creanceId must be a valid UUID"),
});
export type CreanceParams = z.infer<typeof CreanceParamsSchema>;
