import { Decimal } from "decimal.js";
import type { SelectQueryBuilder } from "typeorm";
import { AppDataSource } from "../../config/data-source.js";
import { Client } from "../../entities/Client.js";
import { Creance } from "../../entities/Creance.js";
import { AppError } from "../../utils/AppError.js";
import { shouldBypassAssignmentScope, type UserContext } from "../../utils/queryScoping.js";
import type {
  ClientDetail,
  ClientSortField,
  ClientSummary,
  ListClientsQuery,
  PaginatedClients,
} from "./clients.types.js";

const clientRepo = () => AppDataSource.getRepository(Client);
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
 * to the requesting user. ADMIN and SUPER_USER bypass this scoping check.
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
        .where("assigned.clientId = client.id")
        .andWhere("assigned.assignedUserId = :userId")
        .getQuery();
      return `EXISTS ${exists}`;
    })
    .setParameter("userId", userId);

/**
 * The grouped total is always computed from the créance rows at query level
 * (rule 11) — never cached on Client, so it can't go stale between imports.
 * ADMIN / SUPER_USER return all clients; USER is scoped to assigned clients.
 */
const list = async (
  user: UserContext,
  query: ListClientsQuery,
): Promise<PaginatedClients> => {
  const { page, limit, sortBy, order } = query;

  let baseQb = clientRepo().createQueryBuilder("client");
  if (!shouldBypassAssignmentScope(user.role)) {
    baseQb = scopeToAssignedUser(baseQb, user.userId);
  }

  // Default sort (createdAt desc, id asc tiebreaker) is preserved when sortBy
  // is omitted — purely additive, no behavior change for existing callers.
  const sortField: ClientSortField = sortBy ?? "createdAt";
  const sortOrder = order ?? "desc";
  const sortDir = sortOrder.toUpperCase() as "ASC" | "DESC";

  const rowsQb = baseQb
    .clone()
    .innerJoin(Creance, "cr", "cr.clientId = client.id")
    .select("SUM(cr.amount)", "computedTotal")
    .addSelect("COUNT(cr.id)", "accountCount")
    .orderBy(sortExpression(sortField), sortDir)
    // Stable tiebreaker so paginated results don't shift across pages when
    // multiple rows share the same sort value.
    .addOrderBy("client.id", "ASC")
    .offset((page - 1) * limit)
    .limit(limit);

  for (const column of CLIENT_COLUMNS) {
    rowsQb.addSelect(`client.${column}`, column).addGroupBy(`client.${column}`);
  }

  const [rows, total] = await Promise.all([
    rowsQb.getRawMany<Record<string, unknown>>(),
    baseQb.clone().getCount(),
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
 * Detail view: the client plus its créances.
 * ADMIN / SUPER_USER see every créance and can view clients with 0 assigned créances.
 * USER is scoped strictly to créances assigned to their userId and gets 404 if out of scope.
 */
const getById = async (user: UserContext, clientId: string): Promise<ClientDetail> => {
  const bypassScope = shouldBypassAssignmentScope(user.role);
  const creanceWhere = bypassScope
    ? { clientId }
    : { clientId, assignedUserId: user.userId };

  const [assignedCreance, client, creances] = await Promise.all([
    bypassScope
      ? Promise.resolve(null)
      : creanceRepo().findOne({
          where: { clientId, assignedUserId: user.userId },
          select: { id: true },
        }),
    clientRepo().findOne({ where: { id: clientId } }),
    creanceRepo().find({
      where: creanceWhere,
      select: {
        id: true,
        custcode: true,
        amount: true,
        unpaidInvoiceCount: true,
        engagedAmount: true,
        cardNum: true,
        blacklistReason: true,
        status: true,
        assignedUserId: true,
        lastSyncedAt: true,
      },
      order: { custcode: "ASC" },
    }),
  ]);

  if (!client || (!bypassScope && !assignedCreance)) {
    throw new AppError("Client not found", 404);
  }

  const computedTotal = creances
    .reduce((sum, creance) => sum.plus(creance.amount), new Decimal(0))
    .toFixed(2);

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
    creances: creances.map((creance) => ({
      id: creance.id,
      custcode: creance.custcode,
      amount: creance.amount.toFixed(2),
      unpaidInvoiceCount: creance.unpaidInvoiceCount,
      engagedAmount: creance.engagedAmount.toFixed(2),
      cardNum: creance.cardNum,
      blacklistReason: creance.blacklistReason,
      status: creance.status,
      assignedUserId: creance.assignedUserId,
      lastSyncedAt: creance.lastSyncedAt,
    })),
  };
};

export const ClientsService = {
  list,
  getById,
};
