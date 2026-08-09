import { Decimal } from "decimal.js";
import type { SelectQueryBuilder } from "typeorm";
import { AppDataSource } from "../../config/data-source.js";
import { Client } from "../../entities/Client.js";
import { Creance } from "../../entities/Creance.js";
import { AppError } from "../../utils/AppError.js";
import type {
  ClientDetail,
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
 * Client has no assignedUserId of its own — visibility is derived from its
 * créances: a client is in scope iff at least one of its créances is assigned
 * to the requesting user (rule 7 applied through the join).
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
 * The aggregate spans ALL of the client's créances; the assignment scoping
 * only controls which clients appear at all.
 */
const list = async (
  userId: string,
  query: ListClientsQuery,
): Promise<PaginatedClients> => {
  const { page, limit } = query;

  const baseQb = scopeToAssignedUser(clientRepo().createQueryBuilder("client"), userId);

  const rowsQb = baseQb
    .clone()
    .innerJoin(Creance, "cr", "cr.clientId = client.id")
    .select("SUM(cr.amount)", "computedTotal")
    .addSelect("COUNT(cr.id)", "accountCount")
    .orderBy("client.createdAt", "DESC")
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
 * Detail view: the client plus every one of its créances individually (the
 * "see accounts separately" requirement). Deliberately 404 rather than 403
 * when out of scope — existence of clients outside the caller's assignment
 * must not be probeable.
 */
const getById = async (userId: string, clientId: string): Promise<ClientDetail> => {
  const [assignedCreance, client, creances] = await Promise.all([
    creanceRepo().findOne({
      where: { clientId, assignedUserId: userId },
      select: { id: true },
    }),
    clientRepo().findOne({ where: { id: clientId } }),
    creanceRepo().find({
      where: { clientId },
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

  if (!client || !assignedCreance) {
    throw new AppError("Client not found", 404);
  }

  // Every créance is already loaded for the detail payload, so the total is
  // derived from them directly — one query fewer, same source of truth.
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
