import type { Request, Response } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { env } from "../config/env.js";
import { AppError } from "../utils/AppError.js";
import { verifyToken } from "../utils/jwt.js";
import { ACCESS_TOKEN_COOKIE } from "./auth.middleware.js";

const requestIpKey = (req: Request): string => ipKeyGenerator(req.ip ?? "unknown");

const extractToken = (req: Request): string | undefined => {
  const authorization = req.get("authorization");
  if (authorization?.startsWith("Bearer ")) {
    return authorization.slice("Bearer ".length).trim();
  }
  return (req.cookies as Record<string, string> | undefined)?.[ACCESS_TOKEN_COOKIE];
};

export const apiRateLimitKey = (req: Request): string => {
  const token = extractToken(req);
  if (!token) return `ip:${requestIpKey(req)}`;
  try {
    return `user:${verifyToken(token).userId}`;
  } catch {
    return `ip:${requestIpKey(req)}`;
  }
};

export const authRateLimitKey = (req: Request): string => {
  const username =
    typeof req.body?.username === "string"
      ? req.body.username.trim().toLowerCase()
      : "unknown";
  return `login:${requestIpKey(req)}:${username || "unknown"}`;
};

const handler = (_req: Request, _res: Response, next: (error: AppError) => void) => {
  next(new AppError("Too many requests. Please try again later.", 429));
};

type LimiterOptions = {
  windowMs: number;
  limit: number;
};

export const createApiRateLimiter = ({ windowMs, limit }: LimiterOptions) =>
  rateLimit({
    windowMs,
    limit,
    keyGenerator: apiRateLimitKey,
    handler,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skip: (req) => req.method === "OPTIONS",
  });

export const createAuthRateLimiter = ({ windowMs, limit }: LimiterOptions) =>
  rateLimit({
    windowMs,
    limit,
    keyGenerator: authRateLimitKey,
    handler,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skip: (req) => req.method === "OPTIONS",
  });

export const apiRateLimiter = createApiRateLimiter({
  windowMs: env.API_RATE_LIMIT_WINDOW_MS,
  limit: env.API_RATE_LIMIT_MAX,
});

export const authRateLimiter = createAuthRateLimiter({
  windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
  limit: env.AUTH_RATE_LIMIT_MAX,
});
