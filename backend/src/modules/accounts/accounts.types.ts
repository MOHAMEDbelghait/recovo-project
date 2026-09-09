import { z } from "zod";
import { ACCOUNT_STATUS, type AccountStatus } from "../../entities/Account.js";
import type { ClientType } from "../../entities/Client.js";
import type { CreanceStatus } from "../../entities/Creance.js";
import type { TrackId } from "../../constants/relance.js";
import type { CreanceSummaryItem } from "../../types/creanceSummary.js";

export const AccountIdParamsSchema = z.object({
  id: z.uuid("Account id must be a valid UUID"),
});

export const UpdateAccountStatusSchema = z
  .object({
    status: z.enum(ACCOUNT_STATUS),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  });

export type UpdateAccountStatusInput = z.infer<typeof UpdateAccountStatusSchema>;

/**
 * One créance under an account, in the account detail's `creances[]` list.
 *
 * Extends the canonical `CreanceSummaryItem` with the persisted relance
 * position consumed by the Account Detail receivables table. `accountId` is
 * redundant with the parent account's id but kept for parity with the client-
 * detail creance item shape.
 */
export type AccountCreanceItem = CreanceSummaryItem & {
  relanceTrackId: TrackId;
  relanceStepIndex: number;
};

/**
 * Account detail — mirrors how `ClientDetail` returns `creances[]` today: one
 * account's own fields plus the full list of its own créances.
 *
 * `computedTotal` is SUM of this account's créance amounts, computed at query
 * time, never cached (same rationale as the client-level `computedTotal`).
 * `status` is the account's persisted lifecycle status. `creanceRollupStatus`
 * is derived from its créances via `ACCOUNT_ROLLUP_STATUS_PRIORITY`; it is null
 * only when the account has no créances.
 *
 * `client` is a minimal embed (id + display name) so the account detail view
 * can show a back-link to the owning client without a second round trip.
 */
export type AccountDetail = {
  id: string;
  custcode: string;
  commercialCode: string | null;
  csGroup: string | null;
  accountActiveDate: string | null;
  totalFactureRaw: string | null;
  totalFactureDp: string | null;
  totalFactureCo: string | null;
  paidInvoiceCount: number | null;
  totalGcRaw: string | null;
  createdAt: Date;
  updatedAt: Date;
  computedTotal: string;
  creanceCount: number;
  status: AccountStatus;
  creanceRollupStatus: CreanceStatus | null;
  /**
   * SUM(Payment.amount) across this account's confirmed payment transactions
   * — the PAYMENT-LEDGER total, derived at query time. For active créances,
   * the per-créance `paidAmount` in `CreanceAmountBreakdown` is derived from
   * this same ledger (capped at `originalAmount`); for terminal créances,
   * `paidAmount` is billing-inferred (`originalAmount - amount`).
   */
  confirmedPaymentTotal: string;
  /** `computedTotal - confirmedPaymentTotal`, floored at zero. */
  remainingAmount: string;
  client: {
    id: string;
    type: ClientType;
    displayName: string;
  };
  creances: AccountCreanceItem[];
};
