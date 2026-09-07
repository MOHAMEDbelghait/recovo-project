import { z } from "zod";
import { INTERACTION_TYPE, type InteractionType } from "../../entities/Interaction.js";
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

export const InteractionIdParamsSchema = z.object({
  creanceId: z.string().uuid("creanceId must be a valid UUID"),
  id: z.string().uuid("Interaction id must be a valid UUID"),
});
export type InteractionIdParams = z.infer<typeof InteractionIdParamsSchema>;

export const UpdateInteractionSchema = z.object({
  type: z.enum(INTERACTION_TYPE).optional(),
  notes: z.string().min(1).max(2000).optional(),
  promisedAmount: z.string().optional(),
  promisedDate: z.string().date("promisedDate must be a date (YYYY-MM-DD)").optional(),
});

export type UpdateInteractionInput = z.infer<typeof UpdateInteractionSchema>;

/**
 * One interaction in an API response. `promisedDate` is a calendar date
 * serialized as `YYYY-MM-DD` (DATE column, UTC midnight). `promisedAmount`
 * is a fixed-point string (rule 19).
 */
export type InteractionResponse = {
  id: string;
  creanceId: string | null;
  clientId: string;
  type: InteractionType;
  notes: string;
  promisedAmount: string | null;
  promisedDate: string | null;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
};
