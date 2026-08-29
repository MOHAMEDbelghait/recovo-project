import { z } from "zod";
import type { ClientType } from "../../entities/Client.js";
import type { CreanceStatus } from "../../entities/Creance.js";
import type { CreanceAmountBreakdown } from "../../utils/creanceAmounts.js";

export const AccountIdParamsSchema = z.object({
  id: z.uuid("Account id must be a valid UUID"),
});

/**
 * One créance under an account, in the account detail's `creances[]` list.
 *
 * Mirrors `ClientCreanceItem` from the clients module (same fields, same
 * fixed-point string serialization for decimal amounts) so the frontend can
 * reuse one row component across both views. `accountId` is redundant with
 * the parent account's id but kept for parity with the client-detail creance
 * item shape.
 */
export type AccountCreanceItem = {
  id: string;
  accountId: string;
  amount: string;
  unpaidInvoiceCount: number;
  engagedAmount: string;
  cardNum: string | null;
  blacklistReason: string | null;
  status: CreanceStatus;
  assignedUserId: string | null;
  lastSyncedAt: Date;
  createdAt: Date;
} & CreanceAmountBreakdown;

/**
 * Account detail — mirrors how `ClientDetail` returns `creances[]` today: one
 * account's own fields plus the full list of its own créances.
 *
 * `computedTotal` is SUM of this account's créance amounts, computed at query
 * time, never cached (same rationale as the client-level `computedTotal`).
 * `status` is the account rollup status derived from its créances' statuses
 * via `ACCOUNT_ROLLUP_STATUS_PRIORITY` — see that constant for the (currently
 * unconfirmed) priority assumption. `null` only when the account has no
 * créances, which doesn't occur for accounts that exist by construction.
 *
 * `client` is a minimal embed (id + display name) so the account detail view
 * can show a back-link to the owning client without a second round trip.
 */
export type AccountDetail = {
  id: string;
  custcode: string;
  commercialCode: string | null;
  csGroup: string | null;
  accountActiveDate: Date | null;
  totalFactureRaw: string | null;
  totalFactureDp: string | null;
  totalFactureCo: string | null;
  paidInvoiceCount: number | null;
  totalGcRaw: string | null;
  createdAt: Date;
  updatedAt: Date;
  computedTotal: string;
  creanceCount: number;
  status: CreanceStatus | null;
  /**
   * SUM(Payment.amount) across this account's confirmed payment transactions
   * — the PAYMENT-LEDGER total, derived at query time. Deliberately distinct
   * from the billing-inferred `paidAmount` in each créance's
   * `CreanceAmountBreakdown` (which is `originalAmount - amount`). The two
   * come from different feeds and may temporarily differ; they are never
   * automatically reconciled.
   */
  confirmedPaymentTotal: string;
  client: {
    id: string;
    type: ClientType;
    displayName: string;
  };
  creances: AccountCreanceItem[];
};
