import type { Response } from "express";
import type { AuthRequest } from "../../middlewares/auth.middleware.js";
import { sendPaginated } from "../../utils/pagination.js";
import { InteractionsService } from "./interactions.service.js";
import type { CreateInteractionInput, ListInteractionsQuery } from "./interactions.types.js";

export const list = async (req: AuthRequest, res: Response) => {
  const creanceId = req.params.creanceId as string;
  const query = req.query as unknown as ListInteractionsQuery;
  const { items, page, limit, total } = await InteractionsService.list(req.user!, creanceId, query);
  sendPaginated(res, items, page, limit, total);
};

export const create = async (req: AuthRequest, res: Response) => {
  const creanceId = req.params.creanceId as string;
  const dto = req.body as CreateInteractionInput;
  const interaction = await InteractionsService.create(
    req.user!,
    creanceId,
    dto,
    req.ip ?? null,
    (req.headers["user-agent"] as string) ?? null,
  );
  res.status(201).json({ success: true, data: interaction });
};
