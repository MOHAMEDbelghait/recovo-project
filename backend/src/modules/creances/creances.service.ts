import { IsNull, type FindOptionsWhere } from "typeorm";
import { AppDataSource } from "../../config/data-source.js";
import { AUDIT_ACTIONS } from "../../constants/auditActions.js";
import { Creance } from "../../entities/Creance.js";
import { User } from "../../entities/User.js";
import { AppError } from "../../utils/AppError.js";
import { audit } from "../../utils/auditLogger.js";
import { shouldBypassAssignmentScope, type UserContext } from "../../utils/queryScoping.js";
import type { ListCreancesQuery, PaginatedCreances } from "./creances.types.js";

const creanceRepo = () => AppDataSource.getRepository(Creance);
const userRepo = () => AppDataSource.getRepository(User);

const list = async (
  requestingUser: UserContext,
  query: ListCreancesQuery,
): Promise<PaginatedCreances> => {
  const { page, limit, unassigned, assignedUserId, status } = query;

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

  const [items, total] = await creanceRepo().findAndCount({
    where,
    order: { createdAt: "DESC", id: "ASC" },
    skip: (page - 1) * limit,
    take: limit,
  });

  return { items, page, limit, total };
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
  assign,
  canAccessCreance,
};

