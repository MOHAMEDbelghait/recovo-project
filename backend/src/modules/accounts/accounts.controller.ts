import type { Response } from "express";
import type { AuthRequest } from "../../middlewares/auth.middleware.js";
import { AccountsService } from "./accounts.service.js";

export const getById = async (req: AuthRequest, res: Response) => {
  const account = await AccountsService.getById(req.user!, req.params.id as string);
  res.status(200).json({ success: true, data: account });
};
