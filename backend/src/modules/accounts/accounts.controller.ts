import type { Response } from "express";
import type { AuthRequest } from "../../middlewares/auth.middleware.js";
import { AccountsService } from "./accounts.service.js";
import type { UpdateAccountStatusInput } from "./accounts.types.js";

export const getById = async (req: AuthRequest, res: Response) => {
  const account = await AccountsService.getById(req.user!, req.params.id as string);
  res.status(200).json({ success: true, data: account });
};

export const updateStatus = async (req: AuthRequest, res: Response) => {
  const account = await AccountsService.updateStatus(
    req.user!,
    req.params.id as string,
    req.body as UpdateAccountStatusInput,
  );
  res.status(200).json({ success: true, data: account });
};
