import type { Decimal } from "decimal.js";

export interface CreanceAmountBreakdown {
  /** What the account was invoiced for at créance creation (Creance.originalAmount), before any recovery. */
  originalTotal: string;
  /** What has been paid/recovered since creation (originalAmount - amount). */
  paidAmount: string;
  /** What's still outstanding right now (Creance.amount). */
  remainingAmount: string;
}

/**
 * Single source of truth (rule 32) for the "original total / paid / left"
 * breakdown shown alongside a créance, reused identically by the creances,
 * clients, and accounts modules so their nested créance items never drift.
 *
 * `originalAmount` is captured ONCE at créance creation (first import of its
 * custcode) and never updated afterward by billing re-imports — see the
 * Creance entity's `originalAmount` column comment. `amount` (Tot_Facture_In)
 * is the CURRENT outstanding balance, refreshed on every re-import.
 * `paidAmount` is therefore the genuine payment/recovery progress made since
 * creation: `originalAmount - amount`.
 *
 * Edge case, deliberately not clamped: if new charges push `amount` above
 * `originalAmount` after creation, `paidAmount` goes negative — that is
 * surfaced as-is (a real signal something changed) rather than silently
 * floored to 0.
 */
export const buildCreanceAmountBreakdown = (
  originalAmount: Decimal,
  amount: Decimal,
): CreanceAmountBreakdown => ({
  originalTotal: originalAmount.toFixed(2),
  paidAmount: originalAmount.minus(amount).toFixed(2),
  remainingAmount: amount.toFixed(2),
});
