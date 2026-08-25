import type { Response } from "express";
import type { Writable } from "node:stream";
import type { AuthRequest } from "../../middlewares/auth.middleware.js";
import { NotificationsService } from "./notifications.service.js";
import { sendPaginated } from "../../utils/pagination.js";
import type { DailyDigestExportQuery, ListNotificationsQuery } from "./notifications.types.js";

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

export const exportDailyDigest = async (req: AuthRequest, res: Response) => {
  const query = req.query as unknown as DailyDigestExportQuery;
  const timestamp = new Date().toISOString().split("T")[0];
  const extension = query.format;
  const fileName = `daily-digest-${timestamp}.${extension}`;

  res.setHeader(
    "Content-Type",
    extension === "csv" ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
  res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);

  await NotificationsService.dailyDigestExport(
    req.user!,
    query,
    res as unknown as Writable,
  );
};
