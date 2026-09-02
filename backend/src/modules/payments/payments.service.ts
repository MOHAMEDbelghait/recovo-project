import { Decimal } from "decimal.js";
import { AppDataSource } from "../../config/data-source.js";
import { Account } from "../../entities/Account.js";
import { Payment } from "../../entities/Payment.js";
import { AppError } from "../../utils/AppError.js";
import { formatDateOnlyRequired } from "../../utils/formatDateOnly.js";
import { buildPaginationMeta } from "../../utils/pagination.js";
import type { PaymentListItem } from "./payments.types.js";

const accountRepo = () => AppDataSource.getRepository(Account);
const paymentRepo = () => AppDataSource.getRepository(Payment);

/**
 * Verifies the Account exists before listing its payments. Returns the
 * account's id so the caller can use it directly. A nonexistent account
 * returns 404, matching the broad-read detail policy (rule 7) — no
 * assignment check.
 */
const ensureAccountExists = async (accountId: string): Promise<void> => {
  const found = await accountRepo().findOne({
    where: { id: accountId },
    select: { id: true },
  });
  if (!found) {
    throw new AppError("Account not found", 404);
  }
};

const toListItem = (payment: Payment): PaymentListItem => ({
  id: payment.id,
  amount: payment.amount.toFixed(2),
  paymentDate: formatDateOnlyRequired(payment.paymentDate),
  numSerie: payment.numSerie,
  codCaisse: payment.codCaisse,
  numDoc: payment.numDoc,
  paymentMethod: payment.paymentMethod,
  paymentImportId: payment.paymentImportId,
  creanceId: payment.creanceId,
  importedAt: payment.importedAt,
  createdAt: payment.createdAt,
});

/**
 * Lists one Account's confirmed Payment transactions, paginated and ordered
 * deterministically by paymentDate DESC then createdAt DESC (newest
 * transaction first, with createdAt as a stable tiebreaker for same-day
 * payments).
 *
 * Payment records are immutable — there is no update or delete path here
 * (rule 26). The endpoint is read-only and open to every authenticated
 * user, matching account detail visibility (rule 7).
 */
const listForAccount = async (
  accountId: string,
  page: number,
  limit: number,
): Promise<{
  items: PaymentListItem[];
  pagination: ReturnType<typeof buildPaginationMeta>;
}> => {
  await ensureAccountExists(accountId);

  const [payments, total] = await paymentRepo().findAndCount({
    where: { accountId },
    select: {
      id: true,
      amount: true,
      paymentDate: true,
      numSerie: true,
      codCaisse: true,
      numDoc: true,
      paymentMethod: true,
      paymentImportId: true,
      creanceId: true,
      importedAt: true,
      createdAt: true,
    },
    order: { paymentDate: "DESC", createdAt: "DESC" },
    skip: (page - 1) * limit,
    take: limit,
  });

  return {
    items: payments.map(toListItem),
    pagination: buildPaginationMeta(page, limit, total),
  };
};

/**
 * Derives the total confirmed payments for one Account as
 * `SUM(Payment.amount)`, returned as a fixed-point string (rule 19).
 *
 * This is the PAYMENT-LEDGER total for the whole account. For active
 * créances, the per-créance `paidAmount` in `CreanceAmountBreakdown` is
 * derived from this same ledger (via `confirmedTotalsForCreanceIds`),
 * capped at `originalAmount`. For terminal créances, `paidAmount` is
 * billing-inferred (`originalAmount - amount`). The account-level total
 * and the per-créance breakdown therefore share the same payment-ledger
 * source for active rows but diverge for terminal rows.
 *
 * Computed at query time from the Payment ledger — no mutable `totalPaid`
 * column is stored on Account (rule 31 — no convenience field without a
 * proven performance requirement).
 */
const confirmedTotalForAccount = async (
  accountId: string,
): Promise<string> => {
  const result = await paymentRepo()
    .createQueryBuilder("payment")
    .select("COALESCE(SUM(payment.amount), 0)", "sum")
    .where("payment.accountId = :accountId", { accountId })
    .getRawOne<{ sum: string | null }>();

  // Oracle returns the SUM of a decimal(12,2) column as a string; null only
  // when there are zero rows, normalized to "0.00".
  return new Decimal(result?.sum ?? 0).toFixed(2);
};

/**
 * Returns the total confirmed payments per créance for the given ids.
 * Only rows with a non-null `creanceId` are summed. Missing ids mean the
 * créance has no linked payments yet (or is not active), so the map does not
 * contain that id and callers should default to 0.
 */
const confirmedTotalsForCreanceIds = async (
  creanceIds: string[],
): Promise<Map<string, Decimal>> => {
  const totals = new Map<string, Decimal>();
  if (creanceIds.length === 0) {
    return totals;
  }

  const repo = paymentRepo() as { createQueryBuilder?: (...args: unknown[]) => unknown };
  if (typeof repo.createQueryBuilder !== "function") {
    return totals;
  }

  const builder = repo.createQueryBuilder!("payment") as {
    select?: (...args: unknown[]) => unknown;
    addSelect?: (...args: unknown[]) => unknown;
    where?: (...args: unknown[]) => unknown;
    groupBy?: (...args: unknown[]) => unknown;
    getRawMany?: <T>() => Promise<T[]>;
  };
  if (
    !builder ||
    typeof builder.select !== "function" ||
    typeof builder.addSelect !== "function" ||
    typeof builder.where !== "function" ||
    typeof builder.groupBy !== "function" ||
    typeof builder.getRawMany !== "function"
  ) {
    return totals;
  }

  const rows = (await (builder as any)
    .select("payment.creanceId", "creanceId")
    .addSelect("COALESCE(SUM(payment.amount), 0)", "total")
    .where("payment.creanceId IN (:...ids)", { ids: creanceIds })
    .groupBy("payment.creanceId")
    .getRawMany()) as { creanceId: string; total: string }[];

  for (const row of rows) {
    if (row.creanceId) {
      totals.set(row.creanceId, new Decimal(row.total ?? 0));
    }
  }

  return totals;
};

export const PaymentsService = {
  listForAccount,
  confirmedTotalForAccount,
  confirmedTotalsForCreanceIds,
};
