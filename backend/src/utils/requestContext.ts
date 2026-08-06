import { AsyncLocalStorage } from "node:async_hooks";

export interface RequestContext {
  requestId: string;
}

/**
 * Carries the correlation ID for the lifetime of a request so the logger can
 * stamp every line without each call site having to thread `req.id` through.
 */
export const requestContext = new AsyncLocalStorage<RequestContext>();

export const getRequestId = (): string | undefined =>
  requestContext.getStore()?.requestId;
