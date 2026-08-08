import { AppDataSource } from "../config/data-source.js";
import { AuditLog } from "../entities/Auditlog.js";
import { logger } from "./logger.js";
import type { AuditAction } from "../constants/auditActions.js";

type AuditInput = {
  userId?: string | null;
  username?: string | null;
  action: AuditAction;
  entity: string;
  entityId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
  payload?: Record<string, unknown> | null;
};

// Deliberately never throws — an audit-write failure must not break the
// request it's attached to (rules 16/18, fire-and-forget). Call sites still
// use .catch(() => {}) as a belt-and-suspenders habit, but this function
// resolves either way; failures are logged here instead, at error level,
// so a broken audit pipeline is visible in the logs rather than silent.
export const audit = async (input: AuditInput): Promise<void> => {
  try {
    const repo = AppDataSource.getRepository(AuditLog);
    const entry = repo.create({
      userId: input.userId ?? null,
      username: input.username ?? null,
      action: input.action,
      entity: input.entity,
      entityId: input.entityId ?? null,
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
      requestId: input.requestId ?? null,
      payload: input.payload ?? null,
    });
    await repo.save(entry);
  } catch (err) {
    logger.error("Failed to write audit log entry", {
      action: input.action,
      entity: input.entity,
      err,
    });
  }
};