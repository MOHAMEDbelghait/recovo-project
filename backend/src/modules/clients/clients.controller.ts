import type { Response } from "express";
import type { AuthRequest } from "../../middlewares/auth.middleware.js";
import { sendPaginated } from "../../utils/pagination.js";
import { ClientsService } from "./clients.service.js";
import type { ListClientsQuery } from "./clients.types.js";

export const list = async (req: AuthRequest, res: Response) => {
  // Query params are already validated + coerced by the validateQuery
  // middleware in the route file — the controller receives typed values.
  const query = req.query as unknown as ListClientsQuery;
  const { items, page, limit, total } = await ClientsService.list(req.user!, query);
  sendPaginated(res, items, page, limit, total);
};

export const getById = async (req: AuthRequest, res: Response) => {
  const client = await ClientsService.getById(
    req.user!,
    req.params.id as string,
  );
  res.status(200).json({ success: true, data: client });
};
