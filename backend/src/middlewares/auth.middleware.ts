import type { Request, Response, NextFunction } from "express";
import { AppError } from "../utils/AppError.js";
import { verifyToken } from "../utils/jwt.js";
import { AppDataSource } from "../config/data-source.js";
import { User } from "../entities/User.js";
import { logger } from "../utils/logger.js";

// Matched with res.cookie("token", ...) in auth.controller.ts
export const ACCESS_TOKEN_COOKIE = "token";

export interface AuthRequest extends Request {
  user?: {
    userId: string;
    username: string;
    role: User["role"];
  };
}

const extractToken = (req: Request): string | undefined => {
  const header = req.get("authorization");
  if (header?.startsWith("Bearer "))
    return header.slice("Bearer ".length).trim();
  return (req.cookies as Record<string, string> | undefined)?.[
    ACCESS_TOKEN_COOKIE
  ];
};

/**
 * The only gate this project needs by default — it establishes that the
 * caller is one of the whitelisted users. Per-resource assignment checks
 * belong in the service layer.
 *
 * The JWT is only trusted for its signature + userId — role and isActive
 * are re-fetched from the DB on every request, not read from the token
 * payload. A token stays cryptographically valid for up to JWT_EXPIRES_IN,
 * but an admin deactivating someone or changing their role needs to take
 * effect immediately, not whenever that person's existing token happens
 * to expire.
 */
export const protect = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
) => {
  const token = extractToken(req);

  if (!token) {
    throw new AppError("Authentication required. Please sign in.", 401);
  }

  let decoded;
  try {
    decoded = verifyToken(token);
  } catch {
    logger.warn("protect: token signature/expiry check failed");
    throw new AppError(
      "Invalid or expired session. Please sign in again.",
      401,
    );
  }

  const user = await AppDataSource.getRepository(User).findOne({
    where: { id: decoded.userId },
    select: { id: true, username: true, role: true, isActive: true },
  });

  if (!user || !user.isActive) {
    logger.warn(
      `protect: no active user found for userId ${decoded.userId} from token`,
    );
    throw new AppError(
      "Invalid or expired session. Please sign in again.",
      401,
    );
  }

  req.user = { userId: user.id, username: user.username, role: user.role };
  next();
};
