import type { Request, Response, NextFunction } from "express";
import type { ZodSchema } from "zod";
import { AppError } from "../utils/AppError.js";

const formatIssues = (error: { issues: { path: PropertyKey[]; message: string }[] }) =>
  error.issues // ← was .errors, now .issues in Zod v4
    .map((e) => `${e.path.join(".")}: ${e.message}`)
    .join(", ");

export const validate = (schema: ZodSchema) => {
  return (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return next(new AppError(formatIssues(result.error), 400));
    }
    req.body = result.data;
    next();
  };
};

/**
 * Route params must be validated too (rule 13) — especially when they are used
 * to build a storage path. The parsed value is not written back to `req.params`
 * because Express 5 exposes it as a read-only getter; params always arrive as
 * strings, so validating in place is enough.
 */
export const validateParams = (schema: ZodSchema) => {
  return (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.params);
    if (!result.success) {
      return next(new AppError(formatIssues(result.error), 400));
    }
    next();
  };
};
