import type { Response } from "express";
import type { AuthRequest } from "../../middlewares/auth.middleware.js";
import { CreancesService } from "./creances.service.js";
import { AssignCreanceSchema, ListCreancesQuerySchema } from "./creances.types.js";

export const list = async (req: AuthRequest, res: Response) => {
  const query = ListCreancesQuerySchema.parse(req.query);
  const { items, page, limit, total } = await CreancesService.list(
    req.user!,
    query,
  );

  const totalPages = Math.ceil(total / limit);
  res.status(200).json({
    success: true,
    data: items,
    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasNext: page < totalPages,
      hasPrevious: page > 1,
    },
  });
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
