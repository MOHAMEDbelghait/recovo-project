import type { Decimal } from "decimal.js";

export interface CreanceAmountBreakdown {
  /** What the account was invoiced for at créance creation (Creance.originalAmount), before any recovery. */
  originalTotal: string;
  /** What has been paid/recovered since creation. See buildCreanceAmountBreakdown for the status-dependent formula. */
  paidAmount: string;
  /** What's still outstanding right now. Status-dependent: payment-ledger for active, billing amount for terminal. */
  remainingAmount: string;
}

/**
 * Single source of truth (rule 32) for the "original total / paid / left"
 * breakdown shown alongside a créance, reused identically by the creances,
 * clients, and accounts modules so their nested créance items never drift.
 *
 * The breakdown is STATUS-DEPENDENT — callers must compute `remainingAmount`
 * before calling this helper:
 *
 *   ACTIVE créances (PENDING, IN_PROGRESS, PROMISED, LEGAL, UNRECOVERED):
 *     remainingAmount = max(0, originalAmount - confirmedPaymentsForCreance)
 *     where confirmedPaymentsForCreance = SUM(Payment.amount WHERE
 *     Payment.creanceId = creance.id). Clamped to 0 — never negative.
 *     paidAmount = originalAmount - remainingAmount
 *       = min(originalAmount, confirmedPaymentsForCreance)
 *
 *   TERMINAL créances (PAID, WRITTEN_OFF, DISPUTED):
 *     remainingAmount = creance.amount (the current billing balance,
 *     Tot_Facture_In — refreshed on every billing re-import).
 *     paidAmount = originalAmount - amount (billing-inferred, NOT clamped —
 *     may go negative if new charges push `amount` above `originalAmount`).
 *
 * `originalAmount` is captured ONCE at créance creation (first import of its
 * custcode) and never updated afterward by billing re-imports — see the
 * Creance entity's `originalAmount` column comment.
 *
 * The active-vs-terminal split exists because active recovery cases need a
 * real-time, payment-ledger-accurate outstanding figure, while terminal cases
 * are closed and their billing snapshot is the authoritative remaining value.
 */
export const buildCreanceAmountBreakdown = (
  originalAmount: Decimal,
  remainingAmount: Decimal,
): CreanceAmountBreakdown => ({
  originalTotal: originalAmount.toFixed(2),
  paidAmount: originalAmount.minus(remainingAmount).toFixed(2),
  remainingAmount: remainingAmount.toFixed(2),
});
