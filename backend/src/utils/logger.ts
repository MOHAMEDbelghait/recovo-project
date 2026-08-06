import winston from "winston";
import { env } from "../config/env.js";
import { getRequestId } from "./requestContext.js";

const REQUEST_ID_FALLBACK = "-";

/**
 * Resolves the correlation ID from the ambient request context unless the call
 * site supplied one explicitly (e.g. the error middleware, which holds `req.id`).
 */
const withRequestId = winston.format((info) => {
  info.requestId = info.requestId ?? getRequestId() ?? REQUEST_ID_FALLBACK;
  return info;
});

const developmentFormat = winston.format.combine(
  winston.format.colorize(),
  winston.format.printf(({ level, message, timestamp, requestId, ...meta }) => {
    const rest = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : "";
    return `${timestamp} ${level} [${requestId}] ${message}${rest}`;
  }),
);

export const logger = winston.createLogger({
  level: env.NODE_ENV === "development" ? "debug" : "info",
  format: winston.format.combine(
    withRequestId(),
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    env.NODE_ENV === "development" ? developmentFormat : winston.format.json(),
  ),
  transports: [new winston.transports.Console()],
});
