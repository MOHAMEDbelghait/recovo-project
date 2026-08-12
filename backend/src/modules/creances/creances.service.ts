import { IsNull, MoreThanOrEqual, type FindOptionsOrder, type FindOptionsWhere } from "typeorm";
import { Decimal } from "decimal.js";
import { AppDataSource } from "../../config/data-source.js";
import { AUDIT_ACTIONS } from "../../constants/auditActions.js";
import { Creance } from "../../entities/Creance.js";
import { User } from "../../entities/User.js";
import { AppError } from "../../utils/AppError.js";
import { audit } from "../../utils/auditLogger.js";
import { resolveClientDisplayName } from "../../utils/clientDisplayName.js";
import { shouldBypassAssignmentScope, type UserContext } from "../../utils/queryScoping.js";
import type { CreanceSortField, CreanceListItem, ListCreancesQuery, PaginatedCreances, UpdateCreanceInput } from "./creances.types.js";

const creanceRepo = () => AppDataSource.getRepository(Creance);
const userRepo = () => AppDataSource.getRepository(User);

const buildListWhere = (
  requestingUser: UserContext,
  query: ListCreancesQuery,
): FindOptionsWhere<Creance> => {
  const { unassigned, assignedUserId, status, wilaya, type, minAmount } = query;

  const where: FindOptionsWhere<Creance> = {};

  if (shouldBypassAssignmentScope(requestingUser.role)) {
    if (unassigned === true) {
      where.assignedUserId = IsNull();
    } else if (assignedUserId) {
      where.assignedUserId = assignedUserId;
    }
  } else {
    // USER is strictly scoped to their own userId, ignoring any requested assignedUserId or unassigned params
    where.assignedUserId = requestingUser.userId;
  }

  if (status) {
    where.status = status;
  }

  if (wilaya || type) {
    where.client = {};
    if (wilaya) where.client.wilaya = wilaya;
    if (type) where.client.type = type;
  }

  if (minAmount !== undefined) {
    where.amount = MoreThanOrEqual(new Decimal(minAmount));
  }

  return where;
};

const buildListOrder = (sortBy: CreanceSortField | undefined, order: "asc" | "desc" | undefined): FindOptionsOrder<Creance> => {
  const sortField: CreanceSortField = sortBy ?? "createdAt";
  const sortOrder = order ?? "desc";
  return {
    [sortField]: sortOrder.toUpperCase() as "ASC" | "DESC",
    id: "ASC",
  };
};

const toListItem = ({ client, ...creance }: Creance): CreanceListItem => ({
  ...creance,
  client: { id: client.id, displayName: resolveClientDisplayName(client) },
});

const list = async (
  requestingUser: UserContext,
  query: ListCreancesQuery,
): Promise<PaginatedCreances> => {
  const { page, limit, sortBy, order } = query;

  const where = buildListWhere(requestingUser, query);
  const orderClause = buildListOrder(sortBy, order);

  // Single LEFT JOIN to clients (default "join" relation strategy — one SQL
  // statement, no per-row follow-up queries), selecting only the fields
  // needed to resolve a display name (rule 11), not the whole Client.
  const [rows, total] = await creanceRepo().findAndCount({
    where,
    relations: { client: true },
    select: {
      id: true,
      clientId: true,
      assignedUserId: true,
      custcode: true,
      amount: true,
      unpaidInvoiceCount: true,
      engagedAmount: true,
      cardNum: true,
      blacklistReason: true,
      status: true,
      lastSyncedAt: true,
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
    order: orderClause,
    skip: (page - 1) * limit,
    take: limit,
  });

  const items = rows.map(toListItem);

  return { items, page, limit, total };
};

const getById = async (
  requestingUser: UserContext,
  creanceId: string,
): Promise<CreanceListItem> => {
  const canAccess = await canAccessCreance(requestingUser, creanceId);
  if (!canAccess) {
    throw new AppError("Créance not found", 404);
  }

  const creance = await creanceRepo().findOne({
    where: { id: creanceId },
    relations: { client: true },
    select: {
      id: true,
      clientId: true,
      assignedUserId: true,
      custcode: true,
      amount: true,
      unpaidInvoiceCount: true,
      engagedAmount: true,
      cardNum: true,
      blacklistReason: true,
      status: true,
      lastSyncedAt: true,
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
  });

  if (!creance) {
    throw new AppError("Créance not found", 404);
  }

  return toListItem(creance);
};

const update = async (
  actingUser: UserContext,
  creanceId: string,
  dto: UpdateCreanceInput,
): Promise<CreanceListItem> => {
  const canAccess = await canAccessCreance(actingUser, creanceId);
  if (!canAccess) {
    throw new AppError("Créance not found", 404);
  }

  // Rule 27 — empty update guard.
  if (dto.status === undefined && dto.blacklistReason === undefined) {
    throw new AppError("No changes provided", 400);
  }

  if (dto.status === "PROMISED") {
    throw new AppError(
      "Cannot set PROMISED directly — log an interaction with a promised amount and date instead",
      400,
    );
  }

  const creance = await creanceRepo().findOne({ where: { id: creanceId } });
  if (!creance) {
    throw new AppError("Créance not found", 404);
  }

  const oldStatus = creance.status;

  if (dto.status !== undefined) {
    creance.status = dto.status;
  }
  if (dto.blacklistReason !== undefined) {
    creance.blacklistReason = dto.blacklistReason;
  }

  await creanceRepo().save(creance);

  if (dto.status !== undefined && dto.status !== oldStatus) {
    audit({
      userId: actingUser.userId,
      username: actingUser.username,
      action: AUDIT_ACTIONS.CREANCE_STATUS_CHANGED,
      entity: "CREANCE",
      entityId: creanceId,
      payload: { oldStatus, newStatus: dto.status },
    }).catch(() => {});
  }

  return getById(actingUser, creanceId);
};

const assign = async (
  creanceId: string,
  targetAssignedUserId: string,
  actingUser: UserContext,
): Promise<Creance> => {
  const creance = await creanceRepo().findOne({ where: { id: creanceId } });
  if (!creance) {
    throw new AppError("Créance not found", 404);
  }

  const targetUser = await userRepo().findOne({
    where: { id: targetAssignedUserId },
    select: { id: true, isActive: true },
  });

  if (!targetUser) {
    throw new AppError("Target user not found", 404);
  }

  if (!targetUser.isActive) {
    throw new AppError("User is inactive and cannot be assigned créances", 400);
  }

  const previousAssignedUserId = creance.assignedUserId;
  creance.assignedUserId = targetAssignedUserId;

  const updatedCreance = await creanceRepo().save(creance);

  audit({
    userId: actingUser.userId,
    username: actingUser.username,
    action: AUDIT_ACTIONS.CREANCE_REASSIGNED,
    entity: "CREANCE",
    entityId: creance.id,
    payload: {
      previousAssignedUserId,
      newAssignedUserId: targetAssignedUserId,
    },
  }).catch(() => {});

  return updatedCreance;
};

const canAccessCreance = async (
  user: UserContext,
  creanceId: string,
): Promise<boolean> => {
  if (shouldBypassAssignmentScope(user.role)) {
    const exists = await creanceRepo().findOne({
      where: { id: creanceId },
      select: { id: true },
    });
    return !!exists;
  }

  const assigned = await creanceRepo().findOne({
    where: { id: creanceId, assignedUserId: user.userId },
    select: { id: true },
  });
  return !!assigned;
};

export const CreancesService = {
  list,
  getById,
  update,
  assign,
  canAccessCreance,
};

