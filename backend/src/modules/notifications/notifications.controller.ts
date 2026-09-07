import type { Response } from "express";
import type { Writable } from "node:stream";
import type { AuthRequest } from "../../middlewares/auth.middleware.js";
import { writeCsv, writeXlsx } from "../creances/creances.export.service.js";
import { NotificationsService } from "./notifications.service.js";
import { sendPaginated } from "../../utils/pagination.js";
import { formatDateOnly } from "../../utils/formatDateOnly.js";
import type { NotificationExportQuery, ListNotificationsQuery } from "./notifications.types.js";

export const list = async (req: AuthRequest, res: Response) => {
  const query = req.query as unknown as ListNotificationsQuery;
  const { items, pagination } = await NotificationsService.list(req.user!, query);
  sendPaginated(res, items, pagination.page, pagination.limit, pagination.total);
};

export const unreadCount = async (req: AuthRequest, res: Response) => {
  const count = await NotificationsService.unreadCount(req.user!);
  res.status(200).json({ success: true, data: { count } });
};

export const markAsRead = async (req: AuthRequest, res: Response) => {
  const notification = await NotificationsService.markAsRead(
    req.user!,
    req.params.id as string,
  );
  res.status(200).json({ success: true, data: notification });
};

export const markAllAsRead = async (req: AuthRequest, res: Response) => {
  const result = await NotificationsService.markAllAsRead(req.user!);
  res.status(200).json({ success: true, data: result });
};

export const exportNotification = async (req: AuthRequest, res: Response) => {
  const query = req.query as unknown as NotificationExportQuery;
  const notificationId = req.params.id as string;

  // Authorization, lookup, and row preparation must complete before any
  // file-response headers are set, so 400/403/404 errors are returned as JSON.
  const exportData = await NotificationsService.prepareExportNotification(
    req.user!,
    notificationId,
    query,
  );

  const extension = exportData.format;
  const digestDate = formatDateOnly(exportData.createdAt)?.replaceAll("-", "") ?? "unknown";
  const fileName = `daily-digest-${digestDate}.${extension}`;
  res.setHeader(
    "Content-Type",
    extension === "csv" ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
  res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);

  if (exportData.format === "csv") {
    await writeCsv(exportData.columns, exportData.fetchPage, res as unknown as Writable);
  } else {
    await writeXlsx(exportData.columns, exportData.fetchPage, res as unknown as Writable);
  }
};
