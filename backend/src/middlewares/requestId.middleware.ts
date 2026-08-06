import { randomUUID } from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { requestContext } from "../utils/requestContext.js";

export const REQUEST_ID_HEADER = "X-Request-Id";

/**
 * Must be mounted before every other middleware so nothing can log without a
 * correlation ID. Reuses an upstream ID when the caller already sent one.
 */
export const requestId = (req: Request, res: Response, next: NextFunction) => {
  const incoming = req.get(REQUEST_ID_HEADER);
  const id = incoming?.trim() || randomUUID();

  req.id = id;
  res.setHeader(REQUEST_ID_HEADER, id);

  requestContext.run({ requestId: id }, next);
};
