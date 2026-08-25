import type { Writable } from "node:stream";
import { AppDataSource } from "../../config/data-source.js";
import { RELANCE_TRACKS, selectTrack } from "../../constants/relance.js";
import type { TrackId } from "../../constants/relance.js";
import { Creance } from "../../entities/Creance.js";
import { Notification, NotificationType } from "../../entities/Notification.js";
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
import type { UserContext } from "../../utils/queryScoping.js";
import type {
  DailyDigestExportQuery,
  ListNotificationsQuery,
  NotificationResponse,
} from "./notifications.types.js";

const notificationRepo = () => AppDataSource.getRepository(Notification);
const creanceRepo = () => AppDataSource.getRepository(Creance);
const userRepo = () => AppDataSource.getRepository(User);

const toResponse = (notification: Notification): NotificationResponse => ({
  id: notification.id,
  userId: notification.userId,
  type: notification.type,
  title: notification.title,
  message: notification.message,
  relatedCreanceId: notification.relatedCreanceId,
  isRead: notification.isRead,
  readAt: notification.readAt,
  createdAt: notification.createdAt,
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
): Promise<NotificationResponse> => {
  const notification = notificationRepo().create({
    userId,
    type,
    title,
    message,
    relatedCreanceId: relatedCreanceId ?? null,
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
  resolvedTrackId: TrackId;
  actionLabel: string;
  actor: string;
  amount: string;
  status: string;
};

const buildDailyDigestRow = (creance: Creance): DailyDigestRow => {
  const track = selectTrack(creance.amount, Boolean(creance.account.phone));
  const step = RELANCE_TRACKS[track][creance.relanceStepIndex];
  return {
    custcode: creance.account.custcode,
    clientDisplayName: resolveClientDisplayName(creance.account.client),
    resolvedTrackId: track,
    actionLabel: step.actionLabel,
    actor: step.actor,
    amount: creance.amount.toFixed(2),
    status: creance.status,
  };
};

const DAILY_DIGEST_COLUMNS: ExportColumn<DailyDigestRow>[] = [
  { key: "custcode", label: "Custcode", resolve: (row) => row.custcode },
  { key: "clientDisplayName", label: "Client", resolve: (row) => row.clientDisplayName },
  { key: "resolvedTrackId", label: "Track", resolve: (row) => row.resolvedTrackId },
  { key: "actionLabel", label: "Action", resolve: (row) => row.actionLabel },
  { key: "actor", label: "Actor", resolve: (row) => row.actor },
  { key: "amount", label: "Amount", resolve: (row) => row.amount, numeric: true },
  { key: "status", label: "Status", resolve: (row) => row.status },
];

const dailyDigestExport = async (
  callingUser: UserContext,
  query: DailyDigestExportQuery,
  writable: Writable,
): Promise<void> => {
  if (query.userId !== undefined && callingUser.role !== UserRole.ADMIN) {
    throw new AppError("Forbidden", 403);
  }

  const targetUserId = query.userId ?? callingUser.userId;

  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);

  const creances = await creanceRepo()
    .createQueryBuilder("creance")
    .leftJoinAndSelect("creance.account", "account")
    .leftJoinAndSelect("account.client", "client")
    .where("creance.assignedUserId = :targetUserId", { targetUserId })
    .andWhere("creance.relanceStepUpdatedAt >= :startOfDay", { startOfDay })
    .andWhere("creance.relanceStepUpdatedAt < :endOfDay", { endOfDay })
    .orderBy("creance.relanceStepUpdatedAt", "DESC")
    .getMany();

  // actionLabel/actor are resolved in JS from each créance's current track +
  // relanceStepIndex (not DB columns), so the actionLabel-then-actor grouping
  // that mirrors the digest notification's (actionLabel, actor) buckets can't
  // be expressed as a SQL ORDER BY — sorted here instead. This export is
  // already scoped to one user's single day of activity (unlike the
  // unbounded créance list export), so building the full row set before
  // sorting/streaming is negligible. Array.prototype.sort is stable, so the
  // prior relanceStepUpdatedAt DESC order is preserved as the secondary
  // order within each (actionLabel, actor) group, unchanged from before.
  const rows = creances.map(buildDailyDigestRow).sort((a, b) => {
    const actionCompare = a.actionLabel.localeCompare(b.actionLabel);
    return actionCompare !== 0 ? actionCompare : a.actor.localeCompare(b.actor);
  });

  const fetchPage = async (page: number, limit: number): Promise<DailyDigestRow[]> => {
    return rows.slice((page - 1) * limit, (page - 1) * limit + limit);
  };

  if (query.format === "csv") {
    await writeCsv(DAILY_DIGEST_COLUMNS, fetchPage, writable);
    return;
  }

  if (query.format === "xlsx") {
    await writeXlsx(DAILY_DIGEST_COLUMNS, fetchPage, writable);
    return;
  }

  throw new AppError("Unsupported export format", 400);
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

  const title = "Balance dropped to 0 DZD — review as Paid";
  const message =
    `Account ${custcode} balance dropped to 0 DZD (was ${oldAmount.toFixed(2)} DZD) ` +
    `for client ${clientDisplayName ?? "Unknown"} — review and confirm as Paid if correct.`;

  if (assignedUserId === null) {
    const admins = await userRepo().find({
      where: { role: UserRole.ADMIN, isActive: true },
      select: { id: true },
    });
    for (const admin of admins) {
      createNotification(admin.id, NotificationType.PAYMENT_LIKELY_DETECTED, title, message, creanceId).catch(
        () => {},
      );
    }
  } else {
    createNotification(assignedUserId, NotificationType.PAYMENT_LIKELY_DETECTED, title, message, creanceId).catch(
      () => {},
    );
  }
};

export const NotificationsService = {
  list,
  unreadCount,
  markAsRead,
  markAllAsRead,
  dailyDigestExport,
  notifyPaymentLikely,
};
