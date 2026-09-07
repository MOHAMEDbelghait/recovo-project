import { apiClient, unwrap, unwrapPaginated } from "@/lib/api/client";
import type { Paginated } from "@/types/api";
import type { Notification } from "@/types/notification";

export type DailyDigestExportFormat = "csv" | "xlsx";

export interface ListNotificationsParams {
  page?: number;
  limit?: number;
  isRead?: boolean;
}

export const listNotifications = async (params: ListNotificationsParams = {}): Promise<Paginated<Notification>> => {
  const response = await apiClient.get("/notifications", { params: { page: params.page ?? 1, limit: params.limit ?? 20, ...(params.isRead === undefined ? {} : { isRead: String(params.isRead) }) } });
  return unwrapPaginated<Notification>(response);
};

export const getUnreadNotificationCount = async (): Promise<number> => {
  const response = await apiClient.get("/notifications/unread-count");
  return unwrap<{ count: number }>(response).count;
};

export const markNotificationAsRead = async (id: string): Promise<Notification> => {
  const response = await apiClient.patch(`/notifications/${id}/read`);
  return unwrap<Notification>(response);
};

export const markAllNotificationsAsRead = async (): Promise<number> => {
  const response = await apiClient.patch("/notifications/read-all");
  return unwrap<{ count: number }>(response).count;
};

export const exportDailyDigest = async (id: string, format: DailyDigestExportFormat, createdAt: string): Promise<{ blob: Blob; filename: string }> => {
  const response = await apiClient.get(`/notifications/${id}/export`, {
    params: { format },
    responseType: "blob",
  });
  const disposition = String(response.headers["content-disposition"] ?? "");
  const date = new Date(createdAt);
  const digestDate = Number.isNaN(date.getTime()) ? "unknown" : `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, "0")}${String(date.getUTCDate()).padStart(2, "0")}`;
  const filename = disposition.match(/filename="?([^";]+)"?/i)?.[1] ?? `daily-digest-${digestDate}.${format}`;
  return { blob: response.data as Blob, filename };
};
