import jwt from "jsonwebtoken";
import type { SignOptions } from "jsonwebtoken";
import { AppError } from "./AppError.js";
import { env } from "../config/env.js";

/**
 * No role/permission claims — this project has a fixed whitelist of users with
 * identical access (rule 7). Access scoping is done per-resource in services.
 */
export interface TokenPayload {
  userId: string;
  username: string;
}

const expiresIn = env.JWT_EXPIRES_IN as SignOptions["expiresIn"];

export const signToken = (payload: TokenPayload): string => {
  return jwt.sign(payload, env.JWT_SECRET, { expiresIn });
};

export const verifyToken = (token: string): TokenPayload => {
  try {
    return jwt.verify(token, env.JWT_SECRET) as TokenPayload;
  } catch {
    throw new AppError("Invalid or expired token", 401);
  }
};
