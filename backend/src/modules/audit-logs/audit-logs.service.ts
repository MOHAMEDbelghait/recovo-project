import { Between, LessThanOrEqual, MoreThanOrEqual } from "typeorm";
import { AppDataSource } from "../../config/data-source.js";
import { AuditLog } from "../../entities/AuditLog.js";
import { AppError } from "../../utils/AppError.js";
import type { ListAuditLogsQuery } from "./audit-logs.types.js";

const auditLogRepo = () => AppDataSource.getRepository(AuditLog);

const toRange = (from?: string, to?: string): { createdAt?: unknown } => {
  if (!from && !to) return {};

  const start = from ? new Date(from + "T00:00:00.000Z") : undefined;
  const end = to ? new Date(to + "T23:59:59.999Z") : undefined;

  if (start && end) {
    return { createdAt: Between(start, end) };
  }
  if (start) {
    return { createdAt: MoreThanOrEqual(start) };
  }
  return { createdAt: LessThanOrEqual(end) };
};

const list = async (query: ListAuditLogsQuery) => {
  const { page, limit, userId, entity, action, from, to } = query;

  const where: Record<string, unknown> = {
    ...toRange(from, to),
  };

  if (userId) where.userId = userId;
  if (entity) where.entity = entity;
  if (action) where.action = action;

  const [items, total] = await auditLogRepo().findAndCount({
    where,
    select: {
      id: true,
      userId: true,
      username: true,
      action: true,
      entity: true,
      entityId: true,
      ipAddress: true,
      userAgent: true,
      requestId: true,
      createdAt: true,
    },
    order: { createdAt: "DESC" },
    skip: (page - 1) * limit,
    take: limit,
  });

  return { items, page, limit, total };
};

const getById = async (id: string): Promise<AuditLog> => {
  const log = await auditLogRepo().findOne({ where: { id } });
  if (!log) {
    throw new AppError("Audit log not found", 404);
  }
  return log;
};

export const AuditLogsService = { list, getById };
