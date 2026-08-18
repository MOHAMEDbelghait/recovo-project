import type { Response } from "express";
import type { AuthRequest } from "../../middlewares/auth.middleware.js";
import { RelanceTracksService } from "./relance-tracks.service.js";

export const list = (req: AuthRequest, res: Response) => {
  const data = RelanceTracksService.listTracks();
  res.status(200).json({ success: true, data });
};
