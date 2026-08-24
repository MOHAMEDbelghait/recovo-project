import { AppDataSource } from "../../config/data-source.js";
import { Notification } from "../../entities/Notification.js";
import type { NotificationType } from "../../entities/Notification.js";
import { AppError } from "../../utils/AppError.js";
import { buildPaginationMeta } from "../../utils/pagination.js";
import type { UserContext } from "../../utils/queryScoping.js";
import type { ListNotificationsQuery, NotificationResponse } from "./notifications.types.js";

const notificationRepo = () => AppDataSource.getRepository(Notification);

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

export const NotificationsService = {
  list,
  unreadCount,
  markAsRead,
  markAllAsRead,
};
