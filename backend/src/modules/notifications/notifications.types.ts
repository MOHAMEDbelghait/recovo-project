import { z } from "zod";
import { pageSizeSchema } from "../../utils/pagination.js";
import type { NotificationType } from "../../entities/Notification.js";

export const NotificationIdParamsSchema = z.object({
  id: z.uuid("Notification id must be a valid UUID"),
});

export const ListNotificationsQuerySchema = pageSizeSchema.extend({
  isRead: z
    .enum(["true", "false"])
    .transform((val) => val === "true")
    .optional(),
});

export type ListNotificationsQuery = z.infer<typeof ListNotificationsQuerySchema>;

export const NotificationExportQuerySchema = z.object({
  format: z.enum(["csv", "xlsx"]),
});

export type NotificationExportQuery = z.infer<typeof NotificationExportQuerySchema>;

export type NotificationResponse = {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  relatedCreanceId: string | null;
  relatedCreanceIds: string[] | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
};
