import type { Response } from "express";
import type { AuthRequest } from "../../middlewares/auth.middleware.js";
import { sendPaginated } from "../../utils/pagination.js";
import { AuditLogsService } from "./audit-logs.service.js";
import type { ListAuditLogsQuery } from "./audit-logs.types.js";

export const list = async (req: AuthRequest, res: Response) => {
  const query = req.query as unknown as ListAuditLogsQuery;
  const { items, page, limit, total } = await AuditLogsService.list(query);
  sendPaginated(res, items, page, limit, total);
};

export const getById = async (req: AuthRequest, res: Response) => {
  const id = req.params.id as string;
  const data = await AuditLogsService.getById(id);
  res.status(200).json({ success: true, data });
};
