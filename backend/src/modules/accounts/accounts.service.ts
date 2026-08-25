import { Decimal } from "decimal.js";
import { AppDataSource } from "../../config/data-source.js";
import { computeAccountRollupStatus } from "../../constants/accountRollupStatus.js";
import { Account } from "../../entities/Account.js";
import { Creance } from "../../entities/Creance.js";
import { AppError } from "../../utils/AppError.js";
import { resolveClientDisplayName } from "../../utils/clientDisplayName.js";
import { buildCreanceAmountBreakdown } from "../../utils/creanceAmounts.js";
import { shouldBypassAssignmentScope, type UserContext } from "../../utils/queryScoping.js";
import type { AccountCreanceItem, AccountDetail } from "./accounts.types.js";

const accountRepo = () => AppDataSource.getRepository(Account);
const creanceRepo = () => AppDataSource.getRepository(Creance);

/**
 * Account detail — mirrors how `ClientDetail` returns `creances[]` today: one
 * account's own fields plus the full list of its own créances.
 *
 * Scoping (same pattern used everywhere else in this project — 404, not 403,
 * when out of scope): an account is visible to a USER iff at least one of its
 * créances is assigned to the caller. ADMIN bypasses this check.
 *
 * `computedTotal` is SUM of this account's créance amounts, computed at query
 * time, never cached. `status` is the account rollup status derived from its
 * créances' statuses via `ACCOUNT_ROLLUP_STATUS_PRIORITY` (see that constant
 * for the unconfirmed-priority caveat).
 */
const getById = async (user: UserContext, accountId: string): Promise<AccountDetail> => {
  // Visibility is assignment-scoped (see docstring above): a USER only sees
  // the account at all if at least one of its créances is assigned to them.
  // Once visible, the nested créance list itself is NOT filtered further —
  // a collector working an account sees every créance on it, not just their
  // own assigned ones. ADMIN bypasses the visibility check entirely.
  const [account, allCreances] = await Promise.all([
    accountRepo().findOne({
      where: { id: accountId },
      relations: { client: true },
      select: {
        id: true,
        custcode: true,
        commercialCode: true,
        csGroup: true,
        accountActiveDate: true,
        totalFactureRaw: true,
        totalFactureDp: true,
        totalFactureCo: true,
        paidInvoiceCount: true,
        totalGcRaw: true,
        createdAt: true,
        updatedAt: true,
        client: {
          id: true,
          type: true,
          lastName: true,
          firstName: true,
          organizationName: true,
          contactName: true,
          nameField1: true,
          nameField2: true,
        },
      },
    }),
    creanceRepo().find({
      where: { accountId },
      select: {
        id: true,
        amount: true,
        originalAmount: true,
        unpaidInvoiceCount: true,
        engagedAmount: true,
        cardNum: true,
        blacklistReason: true,
        status: true,
        assignedUserId: true,
        lastSyncedAt: true,
        createdAt: true,
      },
      order: { createdAt: "DESC" },
    }),
  ]);

  if (!account) {
    throw new AppError("Account not found", 404);
  }

  // Out-of-scope accounts return 404, not 403, matching the pattern used
  // everywhere else in this project (rules 7/9) — a USER with no assigned
  // créance on this account gets the same response as a truly missing one.
  if (
    !shouldBypassAssignmentScope(user.role) &&
    !allCreances.some((creance) => creance.assignedUserId === user.userId)
  ) {
    throw new AppError("Account not found", 404);
  }

  const computedTotal = allCreances
    .reduce((sum, creance) => sum.plus(creance.amount), new Decimal(0))
    .toFixed(2);

  const creances: AccountCreanceItem[] = allCreances.map((creance) => ({
    id: creance.id,
    accountId,
    amount: creance.amount.toFixed(2),
    unpaidInvoiceCount: creance.unpaidInvoiceCount,
    engagedAmount: creance.engagedAmount.toFixed(2),
    ...buildCreanceAmountBreakdown(creance.originalAmount, creance.amount),
    cardNum: creance.cardNum,
    blacklistReason: creance.blacklistReason,
    status: creance.status,
    assignedUserId: creance.assignedUserId,
    lastSyncedAt: creance.lastSyncedAt,
    createdAt: creance.createdAt,
  }));

  return {
    id: account.id,
    custcode: account.custcode,
    commercialCode: account.commercialCode,
    csGroup: account.csGroup,
    accountActiveDate: account.accountActiveDate,
    // Raw billing reference decimals — serialized as fixed-point strings
    // (rule 19). These are display/traceability only, never used in business
    // math (see the Account entity column comments).
    totalFactureRaw: account.totalFactureRaw?.toFixed(2) ?? null,
    totalFactureDp: account.totalFactureDp?.toFixed(2) ?? null,
    totalFactureCo: account.totalFactureCo?.toFixed(2) ?? null,
    totalGcRaw: account.totalGcRaw?.toFixed(2) ?? null,
    paidInvoiceCount: account.paidInvoiceCount,
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
    computedTotal,
    creanceCount: allCreances.length,
    status: computeAccountRollupStatus(allCreances.map((c) => c.status)),
    client: {
      id: account.client.id,
      type: account.client.type,
      displayName: resolveClientDisplayName(account.client),
    },
    creances,
  };
};

export const AccountsService = {
  getById,
};
