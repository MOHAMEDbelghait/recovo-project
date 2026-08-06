import type { Request, Response, NextFunction } from "express";
import { env } from "../config/env.js";
import { logger } from "../utils/logger.js";

export const errorHandler = (
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  err: any, // Third-party libs can throw anything, not just Error subclasses
  req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction,
) => {
  const statusCode = err.statusCode || 500;
  const status = err.status || "error";
  const isOperational = err.isOperational === true;

  const logMeta = {
    requestId: req.id,
    method: req.method,
    url: req.originalUrl,
    statusCode,
    stack: err.stack,
  };

  if (isOperational) {
    logger.warn(err.message, logMeta);
  } else {
    logger.error(`Unhandled error: ${err.message}`, logMeta);
  }

  // Ensures Express never falls back to its default HTML error formatter
  res.setHeader("Content-Type", "application/json");

  if (env.NODE_ENV === "development") {
    return res.status(statusCode).json({
      status,
      message: err.message,
      stack: err.stack,
      requestId: req.id,
    });
  }

  if (isOperational) {
    return res.status(statusCode).json({
      status,
      message: err.message,
      requestId: req.id,
    });
  }

  return res.status(500).json({
    status: "error",
    message: "Something went wrong on our end. Please try again later.",
    requestId: req.id,
  });
};
