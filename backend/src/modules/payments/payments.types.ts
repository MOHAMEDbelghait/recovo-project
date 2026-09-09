import { z } from "zod";
import { pageSizeSchema } from "../../utils/pagination.js";

/**
 * Path params for the nested payments routes under accounts. `id` is the
 * parent Account id (UUID), matching the `:id` param name used by the
 * accounts router so `mergeParams: true` exposes it here.
 */
export const AccountPaymentsParamsSchema = z.object({
  id: z.uuid("Account id must be a valid UUID"),
});

export type AccountPaymentsParams = z.infer<typeof AccountPaymentsParamsSchema>;

const dateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD");

/**
 * Shared query params for `GET /accounts/:id/payments` and `GET /creances/:id/payments`.
 * Payments are immutable and ordered deterministically by paymentDate then createdAt.
 */
export const ListPaymentsQuerySchema = pageSizeSchema.extend({
  paymentDateFrom: dateStringSchema.optional(),
  paymentDateTo: dateStringSchema.optional(),
  paymentMethod: z.enum(["VIREMENT", "CHEQUE"]).optional(),
});

export const ListAccountPaymentsQuerySchema = ListPaymentsQuerySchema;

export type ListPaymentsQuery = z.infer<typeof ListPaymentsQuerySchema>;
export type ListAccountPaymentsQuery = ListPaymentsQuery;

/**
 * One payment transaction in the account or créance payment-history list.
 * Decimal amounts are serialized as fixed-point strings (rule 19). `paymentDate` is
 * a calendar date serialized as `YYYY-MM-DD` (DATE column, UTC midnight).
 */
export type PaymentListItem = {
  id: string;
  amount: string;
  paymentDate: string;
  numSerie: string | null;
  codCaisse: string | null;
  numDoc: string | null;
  paymentMethod: string | null;
  paymentImportId: string | null;
  creanceId: string | null;
  creanceReference: string | null;
  creanceCardNum: string | null;
  importedAt: Date;
  createdAt: Date;
};
