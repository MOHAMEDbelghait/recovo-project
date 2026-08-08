import type { Request, Response, NextFunction } from "express";
import { AppError } from "../utils/AppError.js";
import { verifyToken } from "../utils/jwt.js";
import type { TokenPayload } from "../utils/jwt.js";

// Matched with res.cookie("token", ...) in auth.controller.ts
export const ACCESS_TOKEN_COOKIE = "token";

export interface AuthRequest extends Request {
  user?: TokenPayload;
}

const extractToken = (req: Request): string | undefined => {
  const header = req.get("authorization");
  if (header?.startsWith("Bearer ")) return header.slice("Bearer ".length).trim();
  return (req.cookies as Record<string, string> | undefined)?.[
    ACCESS_TOKEN_COOKIE
  ];
};

/**
 * The only gate this project needs by default — it establishes that the
 * caller is one of the whitelisted users. Per-resource assignment checks belong
 * in the service layer.
 */
export const protect = (req: AuthRequest, _res: Response, next: NextFunction) => {
  const token = extractToken(req);

  if (!token) {
    throw new AppError("Authentication required. Please sign in.", 401);
  }

  try {
    req.user = verifyToken(token);
    next();
  } catch {
    throw new AppError("Invalid or expired session. Please sign in again.", 401);
  }
};