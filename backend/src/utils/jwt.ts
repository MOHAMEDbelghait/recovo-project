import jwt from "jsonwebtoken";
import type { SignOptions } from "jsonwebtoken";
import { AppError } from "./AppError.js";
import { env } from "../config/env.js";
import type { UserRole } from "../entities/User.js"; // 1. Import UserRole

export interface TokenPayload {
  userId: string;
  username: string;
  role: UserRole; // 2. Update role type from string to UserRole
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