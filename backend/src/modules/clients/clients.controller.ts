import type { Response } from "express";
import type { AuthRequest } from "../../middlewares/auth.middleware.js";
import { ClientsService } from "./clients.service.js";
import { ListClientsQuerySchema } from "./clients.types.js";

export const list = async (req: AuthRequest, res: Response) => {
  // Query params are clamped, not rejected (rule 10), so parse cannot fail on
  // out-of-range values — only structurally, which the schema also absorbs.
  const query = ListClientsQuerySchema.parse(req.query);
  const { items, page, limit, total } = await ClientsService.list(
    req.user!.userId,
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

export const getById = async (req: AuthRequest, res: Response) => {
  const client = await ClientsService.getById(
    req.user!.userId,
    req.params.id as string,
  );
  res.status(200).json({ success: true, data: client });
};
