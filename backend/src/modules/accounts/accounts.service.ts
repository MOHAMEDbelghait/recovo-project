import { Decimal } from "decimal.js";
import { AppDataSource } from "../../config/data-source.js";
import { computeAccountRollupStatus } from "../../constants/accountRollupStatus.js";
import { AUDIT_ACTIONS } from "../../constants/auditActions.js";
import { ACTIVE_CREANCE_STATUSES } from "../../constants/creanceLifecycle.js";
import { Account } from "../../entities/Account.js";
import { Creance } from "../../entities/Creance.js";
import { UserRole } from "../../entities/User.js";
import { Payment } from "../../entities/Payment.js";
import { AppError } from "../../utils/AppError.js";
import { audit } from "../../utils/auditLogger.js";
import { resolveClientDisplayName } from "../../utils/clientDisplayName.js";
import { buildCreanceAmountBreakdown } from "../../utils/creanceAmounts.js";
import { dateOnlyTransformer } from "../../utils/dateOnlyTransformer.js";
import { formatDateOnly } from "../../utils/formatDateOnly.js";
import type { UserContext } from "../../utils/queryScoping.js";
import { PaymentsService } from "../payments/payments.service.js";
import type {
  AccountCreanceItem,
  AccountDetail,
  UpdateAccountStatusInput,
} from "./accounts.types.js";

const accountRepo = () => AppDataSource.getRepository(Account);
const creanceRepo = () => AppDataSource.getRepository(Creance);
const paymentRepo = () => AppDataSource.getRepository(Payment);

/**
 * Account detail — mirrors how `ClientDetail` returns `creances[]` today: one
 * account's own fields plus the full list of its own créances.
 *
 * Detail visibility follows the broad-read policy used by clients and
 * créances: any authenticated user may fetch any existing account by id,
 * regardless of assignment. Only a genuinely nonexistent account returns 404.
 *
 * `computedTotal` is SUM of this account's créance amounts, computed at query
 * time, never cached. `status` is the persisted account lifecycle status;
 * `creanceRollupStatus` is derived from the account's créances.
 */
const getById = async (_user: UserContext, accountId: string): Promise<AccountDetail> => {
  const [account, allCreances, confirmedPaymentSum] = await Promise.all([
    accountRepo().findOne({
      where: { id: accountId },
      relations: { client: true },
      select: {
        id: true,
        custcode: true,
        status: true,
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
        reference: true,
        blacklistReason: true,
        status: true,
        assignedUserId: true,
        relanceStepIndex: true,
        relanceTrackId: true,
        lastSyncedAt: true,
        createdAt: true,
      },
      order: { createdAt: "DESC" },
    }),
    // SUM(Payment.amount) — the account-level payment-ledger total. For
    // active créances, the per-créance paidAmount is derived from this same
    // ledger (capped at originalAmount); for terminal créances, paidAmount
    // is billing-inferred (originalAmount - amount).
    paymentRepo()
      .createQueryBuilder("payment")
      .select("COALESCE(SUM(payment.amount), 0)", "sum")
      .where("payment.accountId = :accountId", { accountId })
      .getRawOne<{ sum: string | null }>(),
  ]);

  if (!account) {
    throw new AppError("Account not found", 404);
  }

  const computedTotal = allCreances
    .reduce((sum, creance) => sum.plus(creance.amount), new Decimal(0))
    .toFixed(2);

  // Oracle returns SUM of a decimal column as a string; null only when
  // there are zero payment rows, normalized to "0.00".
  const confirmedPaymentTotal = new Decimal(confirmedPaymentSum?.sum ?? 0).toFixed(2);
  const remainingAmount = Decimal.max(0, new Decimal(computedTotal).minus(confirmedPaymentTotal)).toFixed(2);

  const activeCreanceIds = allCreances
    .filter((creance) => ACTIVE_CREANCE_STATUSES.includes(creance.status))
    .map((creance) => creance.id);

  const paidByCreance =
    activeCreanceIds.length > 0
      ? await PaymentsService.confirmedTotalsForCreanceIds(activeCreanceIds)
      : new Map<string, Decimal>();

  const creances: AccountCreanceItem[] = allCreances.map((creance) => {
    const paidTotal = paidByCreance.get(creance.id) ?? new Decimal(0);
    const isActive = ACTIVE_CREANCE_STATUSES.includes(creance.status);
    const remaining = isActive
      ? Decimal.max(0, creance.originalAmount.minus(paidTotal))
      : creance.amount;

    return {
      id: creance.id,
      accountId,
      custcode: account.custcode,
      amount: creance.amount.toFixed(2),
      unpaidInvoiceCount: creance.unpaidInvoiceCount,
      engagedAmount: creance.engagedAmount.toFixed(2),
      ...buildCreanceAmountBreakdown(creance.originalAmount, remaining),
      cardNum: creance.cardNum,
      reference: creance.reference,
      blacklistReason: creance.blacklistReason,
      status: creance.status,
      assignedUserId: creance.assignedUserId,
      relanceTrackId: creance.relanceTrackId,
      relanceStepIndex: creance.relanceStepIndex,
      lastSyncedAt: creance.lastSyncedAt,
      createdAt: creance.createdAt,
    };
  });

  // `dateOnlyTransformer` hydrates Account date columns as Date objects, but
  // defensively normalize any path that may still see a raw string (e.g.
  // mocks, raw queries, or driver edge cases) before formatting.
  const accountActiveDate = dateOnlyTransformer.from(account.accountActiveDate);

  return {
    id: account.id,
    custcode: account.custcode,
    commercialCode: account.commercialCode,
    csGroup: account.csGroup,
    accountActiveDate: formatDateOnly(accountActiveDate),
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
    confirmedPaymentTotal,
    remainingAmount,
    status: account.status,
    creanceRollupStatus: computeAccountRollupStatus(allCreances.map((c) => c.status)),
    client: {
      id: account.client.id,
      type: account.client.type,
      displayName: resolveClientDisplayName(account.client),
    },
    creances,
  };
};

const updateStatus = async (
  user: UserContext,
  accountId: string,
  input: UpdateAccountStatusInput,
): Promise<Account> => {
  const account = await accountRepo().findOne({ where: { id: accountId } });
  if (!account) {
    throw new AppError("Account not found", 404);
  }

  if (user.role === UserRole.USER) {
    const assignedCreance = await creanceRepo().findOne({
      where: { accountId, assignedUserId: user.userId },
      select: { id: true },
    });
    if (!assignedCreance) {
      throw new AppError("You are not assigned to this account", 403);
    }
  }

  const previousStatus = account.status;
  account.status = input.status;
  const updatedAccount = await accountRepo().save(account);

  if (previousStatus !== updatedAccount.status) {
    audit({
      userId: user.userId,
      username: user.username,
      action: AUDIT_ACTIONS.ACCOUNT_STATUS_CHANGED,
      entity: "ACCOUNT",
      entityId: accountId,
      payload: { previousStatus, status: updatedAccount.status },
    }).catch(() => {});
  }

  return updatedAccount;
};

export const AccountsService = {
  getById,
  updateStatus,
};
