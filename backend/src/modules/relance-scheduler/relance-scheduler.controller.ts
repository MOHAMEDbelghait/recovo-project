import type { Response } from "express";
import type { AuthRequest } from "../../middlewares/auth.middleware.js";
import { RelanceSchedulerService } from "./relance-scheduler.service.js";

export const run = async (req: AuthRequest, res: Response) => {
  const summary = await RelanceSchedulerService.runRelanceCheck({
    userId: req.user!.userId,
    username: req.user!.username,
    ipAddress: req.ip ?? null,
    userAgent: (req.headers["user-agent"] as string | undefined) ?? null,
  });

  res.status(200).json({ success: true, data: summary });
};
