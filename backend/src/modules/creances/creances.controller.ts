import type { Response } from "express";
import type { AuthRequest } from "../../middlewares/auth.middleware.js";
import { sendPaginated } from "../../utils/pagination.js";
import { CreancesService } from "./creances.service.js";
import { AssignCreanceSchema } from "./creances.types.js";
import type { ListCreancesQuery } from "./creances.types.js";

export const list = async (req: AuthRequest, res: Response) => {
  // Query params are already validated + coerced by the validateQuery
  // middleware in the route file — the controller receives typed values.
  const query = req.query as unknown as ListCreancesQuery;
  const { items, page, limit, total } = await CreancesService.list(req.user!, query);
  sendPaginated(res, items, page, limit, total);
};

export const assign = async (req: AuthRequest, res: Response) => {
  const creanceId = req.params.id as string;
  const { assignedUserId } = AssignCreanceSchema.parse(req.body);

  const updatedCreance = await CreancesService.assign(
    creanceId,
    assignedUserId,
    req.user!,
  );

  res.status(200).json({
    success: true,
    data: updatedCreance,
  });
};
