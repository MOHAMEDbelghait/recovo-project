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

/**
 * Query params for `GET /accounts/:id/payments`. Only the standard
 * page/limit pagination fragment is accepted — payments are immutable and
 * ordered deterministically by paymentDate then createdAt, so no sort or
 * filter options are exposed (rule 8 — keep the surface minimal).
 */
export const ListAccountPaymentsQuerySchema = pageSizeSchema;

export type ListAccountPaymentsQuery = z.infer<typeof ListAccountPaymentsQuerySchema>;

/**
 * One payment transaction in the account payment-history list. Decimal
 * amounts are serialized as fixed-point strings (rule 19). `paymentDate` is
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
  importedAt: Date;
  createdAt: Date;
};
