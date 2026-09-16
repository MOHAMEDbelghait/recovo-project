import { Decimal } from "decimal.js";
import { In, type SelectQueryBuilder } from "typeorm";
import { AppDataSource } from "../../config/data-source.js";
import { Account } from "../../entities/Account.js";
import { Client } from "../../entities/Client.js";
import { Creance } from "../../entities/Creance.js";
import { RecoveryProcessVersion } from "../../entities/RecoveryProcessVersion.js";

import { ACTIVE_CREANCE_STATUSES } from "../../constants/creanceLifecycle.js";
import { AppError } from "../../utils/AppError.js";
import { buildClientSearchPredicate } from "../../utils/search.js";
import { buildCreanceAmountBreakdown } from "../../utils/creanceAmounts.js";
import { shouldBypassAssignmentScope, type UserContext } from "../../utils/queryScoping.js";
import { PaymentsService } from "../payments/payments.service.js";
import type {
  ClientAccountSummary,
  ClientCreanceItem,
  ClientDetail,
  ClientSortField,
  ClientSummary,
  ListClientsQuery,
  PaginatedClients,
} from "./clients.types.js";

const clientRepo = () => AppDataSource.getRepository(Client);
const accountRepo = () => AppDataSource.getRepository(Account);
const creanceRepo = () => AppDataSource.getRepository(Creance);

/**
 * Oracle folds unquoted identifiers to upper case, and driver behavior on raw
 * alias casing has shifted across TypeORM versions — read both spellings.
 */
const rawValue = (row: Record<string, unknown>, alias: string): unknown =>
  alias in row ? row[alias] : (row[alias.toUpperCase()] ?? null);

const CLIENT_COLUMNS = [
  "id",
  "type",
  "lastName",
  "firstName",
  "organizationName",
  "contactName",
  "nameField1",
  "nameField2",
  "registryNumber",
  "wilaya",
  "address",
  "createdAt",
  "updatedAt",
] as const;

/**
 * Maps a sortBy value to the actual ORDER BY expression for the clients list
 * query. `computedTotal` references the aggregate alias (SUM(cr.amount)) —
 * not a plain column — so it must be ordered by the alias, not
 * `client.computedTotal`. `name` has no single column (the display name is
 * resolved from multiple fields per type), so it sorts by a COALESCE that
 * picks the primary name field for each client type.
 */
const sortExpression = (sortBy: ClientSortField): string => {
  switch (sortBy) {
    case "computedTotal":
      return '"computedTotal"';
    case "name":
      return "COALESCE(client.organizationName, client.lastName, client.nameField1)";
    case "wilaya":
      return "client.wilaya";
    case "createdAt":
      return "client.createdAt";
  }
};

/**
 * Client has no assignedUserId of its own — visibility is derived from its
 * créances: a client is in scope for USER iff at least one of its créances is assigned
 * to the requesting user. ADMIN bypasses this scoping check.
 *
 * The créance→client link is now two hops (Creance.accountId → Account.clientId)
 * after the Account entity was introduced, so the EXISTS subquery joins through
 * accounts rather than reading a direct creances.clientId column (which no
 * longer exists — referencing it throws ORA-00904 at runtime).
 */
const scopeToAssignedUser = <T extends object>(
  qb: SelectQueryBuilder<T>,
  userId: string,
): SelectQueryBuilder<T> =>
  qb
    .where((sub) => {
      const exists = sub
        .subQuery()
        .select("1")
        .from(Creance, "assigned")
        .innerJoin(Account, "assignedAccount", "assignedAccount.id = assigned.accountId")
        .where("assignedAccount.clientId = client.id")
        .andWhere("assigned.assignedUserId = :userId")
        .getQuery();
      return `EXISTS ${exists}`;
    })
    .setParameter("userId", userId);

/**
 * The grouped total is always computed from the créance rows at query level
 * (rule 11) — never cached on Client, so it can't go stale between imports.
 * ADMIN returns all clients; USER is scoped to assigned clients.
 */
const list = async (
  user: UserContext,
  query: ListClientsQuery,
): Promise<PaginatedClients> => {
  const { page, limit, sortBy, order, search, wilaya, type, minAmount, maxAmount } = query;

  let baseQb = clientRepo().createQueryBuilder("client");
  if (!shouldBypassAssignmentScope(user.role)) {
    baseQb = scopeToAssignedUser(baseQb, user.userId);
  }

  if (search) {
    const [predicate, params] = buildClientSearchPredicate(search);
    baseQb = baseQb.andWhere(predicate, params);
  }

  if (wilaya) {
    baseQb = baseQb.andWhere("client.wilaya = :wilaya", { wilaya });
  }

  if (type) {
    baseQb = baseQb.andWhere("client.type = :type", { type });
  }

  // Default sort (createdAt desc, id asc tiebreaker) is preserved when sortBy
  // is omitted — purely additive, no behavior change for existing callers.
  const sortField: ClientSortField = sortBy ?? "createdAt";
  const sortOrder = order ?? "desc";
  const sortDir = sortOrder.toUpperCase() as "ASC" | "DESC";

  const rowsQb = baseQb
    .clone()
    // Creance no longer joins Client directly — reach it via Account
    // (Creance.accountId → Account.clientId). Same two-hop pattern as
    // scopeToAssignedUser above.
    .innerJoin(Account, "acc", "acc.clientId = client.id")
    .innerJoin(Creance, "cr", "cr.accountId = acc.id")
    .select("SUM(cr.amount)", "computedTotal")
    .addSelect("COUNT(DISTINCT acc.id)", "accountCount")
    .orderBy(sortExpression(sortField), sortDir)
    // Stable tiebreaker so paginated results don't shift across pages when
    // multiple rows share the same sort value.
    .addOrderBy("client.id", "ASC")
    .offset((page - 1) * limit)
    .limit(limit);

  for (const column of CLIENT_COLUMNS) {
    rowsQb.addSelect(`client.${column}`, column).addGroupBy(`client.${column}`);
  }

  // minAmount/maxAmount filters on the AGGREGATE computedTotal (SUM of the
  // client's créance amounts), so they must be HAVING clauses — a plain WHERE
  // can't reference an aggregate. Applied after the per-client GROUP BY above.
  if (minAmount !== undefined) {
    rowsQb.having("SUM(cr.amount) >= :minAmount", { minAmount });
  }
  if (maxAmount !== undefined) {
    rowsQb.having("SUM(cr.amount) <= :maxAmount", { maxAmount });
  }

  // Count the same logical dataset as the rows query. The rows query inner-joins
  // Account and Creance, so clients without créances cannot appear in the
  // result set; the count query must use the same joins or it will overcount.
  // Only client ids are selected/loaded to keep the count query light.
  const countQb = baseQb
    .clone()
    .innerJoin(Account, "acc", "acc.clientId = client.id")
    .innerJoin(Creance, "cr", "cr.accountId = acc.id")
    .select("client.id", "id")
    .groupBy("client.id");

  if (minAmount !== undefined) {
    countQb.having("SUM(cr.amount) >= :minAmount", { minAmount });
  }
  if (maxAmount !== undefined) {
    countQb.having("SUM(cr.amount) <= :maxAmount", { maxAmount });
  }

  const totalPromise: Promise<number> = countQb
    .getRawMany<{ id: string }>()
    .then((matchedClients) => matchedClients.length);

  const [rows, total] = await Promise.all([
    rowsQb.getRawMany<Record<string, unknown>>(),
    totalPromise,
  ]);

  const items: ClientSummary[] = rows.map((row) => {
    const base = Object.fromEntries(
      CLIENT_COLUMNS.map((column) => [column, rawValue(row, column)]),
    ) as unknown as Omit<ClientSummary, "computedTotal" | "accountCount">;

    return {
      ...base,
      computedTotal: new Decimal(String(rawValue(row, "computedTotal") ?? 0)).toFixed(2),
      accountCount: Number(rawValue(row, "accountCount") ?? 0),
    };
  });

  return { items, page, limit, total };
};

/**
 * Detail view: the client plus BOTH an `accounts[]` summary (UI "Comptes"
 * section) AND a flattened `creances[]` list (UI "Toutes les créances"
 * section). Both views are used on the same page — this is not redundant.
 *
 * Detail reads follow the broad-read policy: any authenticated user may fetch
 * any existing client by id, regardless of assignment, and receives all of the
 * client's créances and their account summaries. ADMIN additionally includes
 * defensive account skeletons with zero créances; those do not occur through
 * the current import flow.
 *
 * `computedTotal` is the SUM across all of the client's créances, computed at
 * query time and never cached.
 */
const getById = async (user: UserContext, clientId: string): Promise<ClientDetail> => {
  const bypassScope = shouldBypassAssignmentScope(user.role);

  // One round trip: client + (ADMIN only) defensive zero-créance account
  // skeletons + every créance belonging to the client. USER receives the same
  // real account/créance data; the skeleton branch only covers an import state
  // that does not currently occur.
  const [client, allAccounts, scopedCreances] = await Promise.all([
    clientRepo().findOne({ where: { id: clientId } }),
    bypassScope
      ? accountRepo().find({
          where: { clientId },
          select: { id: true, custcode: true },
          order: { custcode: "ASC" },
        })
      : Promise.resolve<Account[]>([]),
    creanceRepo().find({
      where: { account: { clientId } },
      relations: { account: true },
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
        recoveryProcessVersionId: true,
        lastSyncedAt: true,
        createdAt: true,
        account: { id: true, custcode: true },
      },
      order: { account: { custcode: "ASC" }, createdAt: "DESC" },
    }),
  ]);

  if (!client) {
    throw new AppError("Client not found", 404);
  }
  // Detail reads are open to any authenticated user; the nested lists below
  // are no longer filtered by the caller's assignment.

  // Group the client's créances by account to compute per-account summaries.
  const creancesByAccount = new Map<
    string,
    { custcode: string; creances: typeof scopedCreances }
  >();
  for (const creance of scopedCreances) {
    const accId = creance.account.id;
    let entry = creancesByAccount.get(accId);
    if (!entry) {
      entry = { custcode: creance.account.custcode, creances: [] };
      creancesByAccount.set(accId, entry);
    }
    entry.creances.push(creance);
  }

  // ADMIN starts from the defensive full account skeleton so zero-créance
  // accounts still appear. USER derives the same current account set from all
  // client créances; current imports always create accounts with a créance.
  const accountRows = bypassScope
    ? allAccounts.map((acc) => ({
        id: acc.id,
        custcode: acc.custcode,
        creances: creancesByAccount.get(acc.id)?.creances ?? [],
      }))
    : Array.from(creancesByAccount.entries()).map(([id, entry]) => ({
        id,
        custcode: entry.custcode,
        creances: entry.creances,
      }));

  const accounts: ClientAccountSummary[] = accountRows
    .map(({ id, custcode, creances }) => ({
      id,
      custcode,
      creanceCount: creances.length,
      total: creances
        .reduce((sum, c) => sum.plus(c.amount), new Decimal(0))
        .toFixed(2),
    }))
    // Stable order by custcode — matches the creances[] ordering below.
    .sort((a, b) => a.custcode.localeCompare(b.custcode));

  // Client-level computedTotal: SUM across all of the client's créances.
  const computedTotal = scopedCreances
    .reduce((sum, creance) => sum.plus(creance.amount), new Decimal(0))
    .toFixed(2);

  const activeCreanceIds = scopedCreances
    .filter((creance) => ACTIVE_CREANCE_STATUSES.includes(creance.status))
    .map((creance) => creance.id);

  const paidByCreance =
    activeCreanceIds.length > 0
      ? await PaymentsService.confirmedTotalsForCreanceIds(activeCreanceIds)
      : new Map<string, Decimal>();

  const versionIds = [...new Set(scopedCreances.map((c) => c.recoveryProcessVersionId).filter(Boolean))];
  const versions =
    versionIds.length === 0
      ? []
      : await AppDataSource.getRepository(RecoveryProcessVersion).find({
          where: { id: In(versionIds) },
          relations: { recoveryProcess: true },
          select: {
            id: true,
            versionNumber: true,
            recoveryProcess: { id: true, name: true },
          },
        });
  const versionById = new Map(versions.map((v) => [v.id, v]));

  const creances: ClientCreanceItem[] = scopedCreances.map((creance) => {
    const paidTotal = paidByCreance.get(creance.id) ?? new Decimal(0);
    const isActive = ACTIVE_CREANCE_STATUSES.includes(creance.status);
    const remaining = isActive
      ? Decimal.max(0, creance.originalAmount.minus(paidTotal))
      : creance.amount;
    const version = versionById.get(creance.recoveryProcessVersionId);
    const recoveryProcess = version
      ? {
          id: version.recoveryProcess.id,
          name: version.recoveryProcess.name,
          versionId: version.id,
          versionNumber: version.versionNumber,
        }
      : null;

    return {
      id: creance.id,
      accountId: creance.account.id,
      custcode: creance.account.custcode,
      amount: creance.amount.toFixed(2),
      unpaidInvoiceCount: creance.unpaidInvoiceCount,
      engagedAmount: creance.engagedAmount.toFixed(2),
      ...buildCreanceAmountBreakdown(creance.originalAmount, remaining),
      cardNum: creance.cardNum,
      reference: creance.reference,
      blacklistReason: creance.blacklistReason,
      status: creance.status,
      assignedUserId: creance.assignedUserId,
      recoveryProcess,
      lastSyncedAt: creance.lastSyncedAt,
      createdAt: creance.createdAt,
    };
  });

  return {
    id: client.id,
    type: client.type,
    lastName: client.lastName,
    firstName: client.firstName,
    organizationName: client.organizationName,
    contactName: client.contactName,
    nameField1: client.nameField1,
    nameField2: client.nameField2,
    registryNumber: client.registryNumber,
    wilaya: client.wilaya,
    address: client.address,
    createdAt: client.createdAt,
    updatedAt: client.updatedAt,
    computedTotal,
    accounts,
    creances,
  };
};

export const ClientsService = {
  list,
  getById,
};
