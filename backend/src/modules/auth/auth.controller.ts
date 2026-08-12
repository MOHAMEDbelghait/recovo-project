import type { Request, Response } from "express";
import type { AuthRequest } from "../../middlewares/auth.middleware.js";
import * as AuthService from "./auth.service.js";
import { env } from "../../config/env.js";

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/",
};

export const me = (req: AuthRequest, res: Response) => {
  const user = req.user!;
  res.status(200).json({
    success: true,
    data: { id: user.userId, username: user.username, role: user.role },
  });
};

export const login = async (req: Request, res: Response) => {
  const { username, password } = req.body;
  const { token, user } = await AuthService.login(username, password);

  res.cookie("token", token, {
    ...COOKIE_OPTIONS,
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  });

  res.status(200).json({ success: true, data: { user } });
};

export const logout = async (_req: Request, res: Response) => {
  // Pass matching security options so browsers accept the cookie removal
  res.clearCookie("token", COOKIE_OPTIONS);
  res.status(200).json({ success: true, message: "Logged out successfully" });
};