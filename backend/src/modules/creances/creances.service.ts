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

/**
 * Fields selected on the embedded account + its nested client for every
 * créance list/detail query. Defined once so list and getById can't drift on
 * which client name fields they load (rule 11 — only what's needed to resolve
 * a display name, not the whole Client).
 */
const ACCOUNT_CLIENT_SELECT = {
  id: true,
  custcode: true,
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
} as const;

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

  // Client-level filters (wilaya, type) now live two hops away through the
  // account: Creance → Account.client.{wilaya,type}. TypeORM find-options
  // nested where generates the joins automatically.
  if (wilaya || type) {
    const clientWhere: FindOptionsWhere<Creance["account"]["client"]> = {};
    if (wilaya) clientWhere.wilaya = wilaya;
    if (type) clientWhere.type = type;
    where.account = { client: clientWhere };
  }

  if (minAmount !== undefined) {
    where.amount = MoreThanOrEqual(new Decimal(minAmount));
  }

  return where;
};

/**
 * `custcode` is no longer a Creance column — it lives on the joined Account.
 * TypeORM find-options support ordering by a nested relation path
 * (`account.custcode`), which generates the correct JOIN ... ORDER BY without
 * needing a hand-written QueryBuilder. Every other sort field is a local
 * Creance column and orders directly.
 */
const buildListOrder = (
  sortBy: CreanceSortField | undefined,
  order: "asc" | "desc" | undefined,
): FindOptionsOrder<Creance> => {
  const sortField: CreanceSortField = sortBy ?? "createdAt";
  const sortOrder = order ?? "desc";
  const dir = sortOrder.toUpperCase() as "ASC" | "DESC";
  if (sortField === "custcode") {
    return { account: { custcode: dir }, id: "ASC" };
  }
  return { [sortField]: dir, id: "ASC" } as FindOptionsOrder<Creance>;
};

/**
 * Maps a loaded Creance (with its `account.client` relation populated) to the
 * API response item. `amount` and `engagedAmount` are decimal columns — they
 * come back as Decimal instances via the transformer and are serialized to
 * fixed-point strings here (rule 19) so the JSON response never carries a
 * float.
 */
const toListItem = (creance: Creance): CreanceListItem => {
  const { account, amount, engagedAmount, ...rest } = creance;
  return {
    ...rest,
    amount: amount.toFixed(2),
    engagedAmount: engagedAmount.toFixed(2),
    account: {
      id: account.id,
      custcode: account.custcode,
      client: {
        id: account.client.id,
        displayName: resolveClientDisplayName(account.client),
      },
    },
  };
};

const list = async (
  requestingUser: UserContext,
  query: ListCreancesQuery,
): Promise<PaginatedCreances> => {
  const { page, limit, sortBy, order } = query;

  const where = buildListWhere(requestingUser, query);
  const orderClause = buildListOrder(sortBy, order);

  // Two-hop join (Creance → Account → Client) via find-options relations.
  // Default "join" relation strategy emits one SQL statement with the joins,
  // no per-row follow-up queries (rule 11). Only the fields needed for the
  // list item + display name resolution are selected.
  const [rows, total] = await creanceRepo().findAndCount({
    where,
    relations: { account: { client: true } },
    select: {
      id: true,
      assignedUserId: true,
      amount: true,
      unpaidInvoiceCount: true,
      engagedAmount: true,
      cardNum: true,
      blacklistReason: true,
      status: true,
      lastSyncedAt: true,
      createdAt: true,
      updatedAt: true,
      account: ACCOUNT_CLIENT_SELECT,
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
    relations: { account: { client: true } },
    select: {
      id: true,
      assignedUserId: true,
      amount: true,
      unpaidInvoiceCount: true,
      engagedAmount: true,
      cardNum: true,
      blacklistReason: true,
      status: true,
      lastSyncedAt: true,
      createdAt: true,
      updatedAt: true,
      account: ACCOUNT_CLIENT_SELECT,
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

/**
 * Manual relance-stage override. This deliberately bypasses the aging-based
 * scheduler for a single write, but it does NOT reset the aging anchor:
 * Creance.createdAt is unchanged, so the next scheduler run will recompute the
 * same days-since-creation stage and, if that computed stage is higher than the
 * manually set value, will silently overwrite it back upward. Setting a stage
 * that is higher than the computed one sticks permanently, because the scheduler
 * only ever advances (`target.stage > creance.relanceStage`) and never reverts.
 * A true "restart the sequence" feature would need an aging-anchor reset, which
 * is out of scope here.
 */
const setRelanceStage = async (
  actingUser: UserContext,
  creanceId: string,
  newStage: number,
): Promise<CreanceListItem> => {
  const canAccess = await canAccessCreance(actingUser, creanceId);
  if (!canAccess) {
    throw new AppError("Créance not found", 404);
  }

  const creance = await creanceRepo().findOne({
    where: { id: creanceId },
    select: { id: true, relanceStage: true },
  });
  if (!creance) {
    throw new AppError("Créance not found", 404);
  }

  const oldStage = creance.relanceStage;

  // Rule 27 — empty/no-op update guard.
  if (newStage === oldStage) {
    throw new AppError("No changes provided", 400);
  }

  // Move relanceStage and its companion timestamp together, exactly as the
  // scheduler does — these two fields are never written independently.
  await creanceRepo().update(
    { id: creanceId },
    { relanceStage: newStage, relanceStageUpdatedAt: new Date() },
  );

  audit({
    userId: actingUser.userId,
    username: actingUser.username,
    action: AUDIT_ACTIONS.RELANCE_STAGE_MANUALLY_SET,
    entity: "CREANCE",
    entityId: creanceId,
    payload: { oldStage, newStage },
  }).catch(() => {});

  return getById(actingUser, creanceId);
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
  setRelanceStage,
  canAccessCreance,
};

