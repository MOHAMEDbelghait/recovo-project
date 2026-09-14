import crypto from "node:crypto";
import type { Writable } from "node:stream";
import { In } from "typeorm";
import { AppDataSource } from "../../config/data-source.js";
import { Creance } from "../../entities/Creance.js";
import { Notification, NotificationType } from "../../entities/Notification.js";
import { RecoveryProcessVersion } from "../../entities/RecoveryProcessVersion.js";
import { User, UserRole } from "../../entities/User.js";
import type { Decimal } from "decimal.js";
import {
  type ExportColumn,
  writeCsv,
  writeXlsx,
} from "../creances/creances.export.service.js";
import { AppError } from "../../utils/AppError.js";
import { buildPaginationMeta } from "../../utils/pagination.js";
import { resolveClientDisplayName } from "../../utils/clientDisplayName.js";
import { logger } from "../../utils/logger.js";
import type { UserContext } from "../../utils/queryScoping.js";
import type {
  NotificationExportQuery,
  ListNotificationsQuery,
  NotificationResponse,
} from "./notifications.types.js";

const notificationRepo = () => AppDataSource.getRepository(Notification);
const creanceRepo = () => AppDataSource.getRepository(Creance);
const userRepo = () => AppDataSource.getRepository(User);

/**
 * Deterministic primary key for payment-likely notifications.
 *
 * Using a stable key derived from (notification type, créance, user) lets the
 * existing PRIMARY KEY constraint on notifications.id act as the dedup guard:
 * concurrent producers that both see "no notification exists" will compute the
 * same id, so only the first INSERT succeeds and the second gets a unique
 * constraint violation that we swallow. Legacy notifications created before this
 * change still have random UUIDs, so we also check existence by (type,
 * relatedCreanceId) before inserting.
 */
const buildPaymentLikelyNotificationId = (creanceId: string, userId: string): string => {
  const hash = crypto
    .createHash("sha256")
    .update(`${NotificationType.PAYMENT_LIKELY_DETECTED}:${creanceId}:${userId}`)
    .digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}-${hash.slice(16, 20)}-${hash.slice(20, 32)}`;
};

const isUniqueConstraintViolation = (err: unknown): boolean => {
  if (!(err instanceof Error)) return false;
  const code = (err as { code?: string; errorNum?: number }).code ?? String((err as { errorNum?: number }).errorNum);
  return /ORA-00001/.test(err.message) || code === "ORA-00001";
};

const toResponse = (notification: Notification): NotificationResponse => ({
  id: notification.id,
  userId: notification.userId,
  type: notification.type,
  title: notification.title,
  message: notification.message,
  relatedCreanceId: notification.relatedCreanceId,
  relatedCreanceIds: notification.relatedCreanceIds,
  isRead: notification.isRead,
  readAt: notification.readAt?.toISOString() ?? null,
  createdAt: notification.createdAt.toISOString(),
});

/**
 * Internal helper used by server-side jobs (scheduler, billing-import, etc.)
 * to create notifications without an HTTP round-trip.
 */
export const createNotification = async (
  userId: string,
  type: NotificationType,
  title: string,
  message: string,
  relatedCreanceId?: string | null,
  relatedCreanceIds?: string[] | null,
): Promise<NotificationResponse> => {
  const notification = notificationRepo().create({
    userId,
    type,
    title,
    message,
    relatedCreanceId: relatedCreanceId ?? null,
    relatedCreanceIds: relatedCreanceIds ?? null,
    isRead: false,
  });

  const saved = await notificationRepo().save(notification);
  return toResponse(saved);
};

/**
 * Builds the notification payload used when a créance's relanceStepIndex
 * moves forward. The wording is the same for assigned and unassigned cases;
 * the unassigned variant explicitly flags that no collector is responsible.
 */
export const buildRelanceStepNotification = (
  custcode: string,
  stepIndex: number,
  actionLabel: string,
  isUnassigned: boolean,
): { type: NotificationType; title: string; message: string } => {
  if (isUnassigned) {
    return {
      type: NotificationType.UNASSIGNED_CREANCE_ADVANCED,
      title: `Unassigned créance advanced to step ${stepIndex}`,
      message: `Unassigned créance ${custcode} advanced to relance step ${stepIndex} (${actionLabel}) — no collector responsible.`,
    };
  }

  return {
    type: NotificationType.RELANCE_STEP_ADVANCED,
    title: `Créance relance advanced to step ${stepIndex}`,
    message: `Créance ${custcode} advanced to relance step ${stepIndex} (${actionLabel}).`,
  };
};

const list = async (
  user: UserContext,
  query: ListNotificationsQuery,
): Promise<{ items: NotificationResponse[]; pagination: ReturnType<typeof buildPaginationMeta> }> => {
  const { page, limit, isRead } = query;
  const where: Record<string, unknown> = { userId: user.userId };
  if (isRead !== undefined) {
    where.isRead = isRead;
  }

  const [notifications, total] = await notificationRepo().findAndCount({
    where,
    order: { createdAt: "DESC" },
    skip: (page - 1) * limit,
    take: limit,
  });

  return {
    items: notifications.map(toResponse),
    pagination: buildPaginationMeta(page, limit, total),
  };
};

const unreadCount = async (user: UserContext): Promise<number> => {
  return notificationRepo().count({
    where: { userId: user.userId, isRead: false },
  });
};

const markAsRead = async (user: UserContext, id: string): Promise<NotificationResponse> => {
  const notification = await notificationRepo().findOne({
    where: { id, userId: user.userId },
  });

  if (!notification) {
    throw new AppError("Notification not found", 404);
  }

  notification.isRead = true;
  notification.readAt = new Date();

  const saved = await notificationRepo().save(notification);
  return toResponse(saved);
};

const markAllAsRead = async (user: UserContext): Promise<{ count: number }> => {
  const result = await notificationRepo()
    .createQueryBuilder()
    .update(Notification)
    .set({ isRead: true, readAt: new Date() })
    .where("userId = :userId AND isRead = :isRead", { userId: user.userId, isRead: false })
    .execute();

  return { count: result.affected ?? 0 };
};

type DailyDigestRow = {
  custcode: string;
  clientDisplayName: string | null;
  relanceTrackId: string | null;
  actionLabel: string;
  actor: string;
  amount: string;
  status: string;
};

const buildDailyDigestRow = (
  creance: Creance,
  version: RecoveryProcessVersion | undefined,
): DailyDigestRow => {
  const step = version?.steps
    ?.sort((a, b) => a.stepIndex - b.stepIndex)
    .find((s) => s.stepIndex === creance.relanceStepIndex);

  const actionConfig = step?.actionConfig
    ? (JSON.parse(step.actionConfig) as Record<string, unknown>)
    : {};
  const legacyActionLabel =
    typeof actionConfig.legacyActionLabel === "string" ? actionConfig.legacyActionLabel : undefined;
  const legacyActor =
    typeof actionConfig.legacyActor === "string" ? actionConfig.legacyActor : undefined;
  const actionLabel =
    step?.actionType === "PLACEHOLDER" && legacyActionLabel
      ? legacyActionLabel
      : (step?.actionType ?? "PLACEHOLDER");
  const actor =
    step?.actionType === "PLACEHOLDER" && legacyActor
      ? legacyActor
      : "SYSTEM";

  return {
    custcode: creance.account.custcode,
    clientDisplayName: resolveClientDisplayName(creance.account.client),
    relanceTrackId: version?.recoveryProcess?.name ?? null,
    actionLabel,
    actor,
    amount: creance.amount.toFixed(2),
    status: creance.status,
  };
};

const DAILY_DIGEST_COLUMNS: ExportColumn<DailyDigestRow>[] = [
  { key: "custcode", label: "Custcode", resolve: (row) => row.custcode },
  { key: "clientDisplayName", label: "Client", resolve: (row) => row.clientDisplayName },
  { key: "relanceTrackId", label: "Track", resolve: (row) => row.relanceTrackId },
  { key: "actionLabel", label: "Action", resolve: (row) => row.actionLabel },
  { key: "actor", label: "Actor", resolve: (row) => row.actor },
  { key: "amount", label: "Amount", resolve: (row) => row.amount, numeric: true },
  { key: "status", label: "Status", resolve: (row) => row.status },
];

type DailyDigestExport = {
  format: "csv" | "xlsx";
  columns: ExportColumn<DailyDigestRow>[];
  fetchPage: (page: number, limit: number) => Promise<DailyDigestRow[]>;
  /** The digest notification's creation timestamp — used for the download filename. */
  createdAt: Date;
};

/**
 * Validates the request, authorizes the caller, and loads the rows that will be
 * streamed. All error conditions (not found, forbidden, unsupported format) are
 * thrown before any response headers are written so the controller can decide
 * whether to return a JSON error or a file response.
 */
const prepareExportNotification = async (
  callingUser: UserContext,
  notificationId: string,
  query: NotificationExportQuery,
): Promise<DailyDigestExport> => {
  const notification = await notificationRepo().findOne({ where: { id: notificationId } });
  if (!notification || notification.type !== NotificationType.DAILY_ACTION_DIGEST) {
    throw new AppError("Notification not found", 404);
  }
  if (notification.userId !== callingUser.userId && callingUser.role !== UserRole.ADMIN) {
    throw new AppError("Forbidden", 403);
  }

  const relatedCreanceIds = notification.relatedCreanceIds ?? [];
  const creances = relatedCreanceIds.length === 0
    ? []
    : await creanceRepo().find({
        where: { id: In(relatedCreanceIds) },
        relations: { account: { client: true } },
      });

  const versionIds = [...new Set(creances.map((c) => c.recoveryProcessVersionId).filter((id): id is string => id !== null))];
  const versions = versionIds.length === 0
    ? []
    : await AppDataSource.getRepository(RecoveryProcessVersion).find({
        where: { id: In(versionIds) },
        relations: { recoveryProcess: true, steps: true },
      });
  const versionById = new Map(versions.map((v) => [v.id, v]));

  const rows = creances.map((c) => {
    const version = c.recoveryProcessVersionId ? versionById.get(c.recoveryProcessVersionId) : undefined;
    return buildDailyDigestRow(c, version);
  }).sort((a, b) => {
    const actionCompare = a.actionLabel.localeCompare(b.actionLabel);
    return actionCompare !== 0 ? actionCompare : a.actor.localeCompare(b.actor);
  });
  const fetchPage = async (page: number, limit: number): Promise<DailyDigestRow[]> =>
    rows.slice((page - 1) * limit, page * limit);

  if (query.format !== "csv" && query.format !== "xlsx") {
    throw new AppError("Unsupported export format", 400);
  }

  return { format: query.format, columns: DAILY_DIGEST_COLUMNS, fetchPage, createdAt: notification.createdAt };
};

const exportNotification = async (
  callingUser: UserContext,
  notificationId: string,
  query: NotificationExportQuery,
  writable: Writable,
): Promise<void> => {
  const exportData = await prepareExportNotification(callingUser, notificationId, query);

  if (exportData.format === "csv") {
    await writeCsv(exportData.columns, exportData.fetchPage, writable);
    return;
  }

  await writeXlsx(exportData.columns, exportData.fetchPage, writable);
};

export interface PaymentLikelyPayload {
  creanceId: string;
  assignedUserId: string | null;
  custcode: string;
  clientDisplayName: string | null;
  oldAmount: Decimal;
}

const notifyPaymentLikely = async (payload: PaymentLikelyPayload): Promise<void> => {
  const { creanceId, assignedUserId, custcode, clientDisplayName, oldAmount } = payload;

  // Centralized deduplication: a créance should only ever trigger one batch of
  // PAYMENT_LIKELY_DETECTED notifications. This mirrors the guard the scheduler
  // previously had inline and now applies to the billing-import path too.
  const alreadyNotified = await notificationRepo().findOne({
    where: { type: NotificationType.PAYMENT_LIKELY_DETECTED, relatedCreanceId: creanceId },
    select: { id: true },
  });
  if (alreadyNotified) {
    return;
  }

  const title = "Balance dropped to 0 DZD — review as Paid";
  const message =
    `Account ${custcode} balance dropped to 0 DZD (was ${oldAmount.toFixed(2)} DZD) ` +
    `for client ${clientDisplayName ?? "Unknown"} — review and confirm as Paid if correct.`;

  const targetUserIds =
    assignedUserId === null
      ? (await userRepo().find({ where: { role: UserRole.ADMIN, isActive: true }, select: { id: true } })).map(
          (admin) => admin.id,
        )
      : [assignedUserId];

  for (const userId of targetUserIds) {
    const notification = notificationRepo().create({
      id: buildPaymentLikelyNotificationId(creanceId, userId),
      userId,
      type: NotificationType.PAYMENT_LIKELY_DETECTED,
      title,
      message,
      relatedCreanceId: creanceId,
    });

    try {
      await notificationRepo().save(notification);
    } catch (err) {
      // If another producer beat us to the insert (race on the deterministic PK),
      // the notification is already created; ignore. Otherwise log and swallow
      // because notification failures must never break the caller's transaction.
      if (!isUniqueConstraintViolation(err)) {
        logger.warn("Payment-likely notification creation failed", {
          creanceId,
          userId,
          reason: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }
};

export const NotificationsService = {
  list,
  unreadCount,
  markAsRead,
  markAllAsRead,
  prepareExportNotification,
  exportNotification,
  notifyPaymentLikely,
};
