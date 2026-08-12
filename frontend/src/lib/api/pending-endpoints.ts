import { ApiError } from "@/types/api";

/**
 * Endpoints the V1 frontend calls that don't exist on the backend yet (see
 * backend/backend-suggestions.md). Tracked in one place so it's obvious what to unwire once the
 * backend ships the real thing, and so callers show a specific message instead of a generic error.
 */
export const PENDING_ENDPOINTS = {
  EDIT_CREANCE: {
    label: "Editing créances",
    suggestionRef: "backend/backend-suggestions.md #2 (Créance edit endpoint)",
  },
} as const;

export type PendingEndpointKey = keyof typeof PENDING_ENDPOINTS;

export class PendingBackendError extends Error {
  constructor(key: PendingEndpointKey) {
    const entry = PENDING_ENDPOINTS[key];
    super(`${entry.label} requires a backend update — not available yet (see ${entry.suggestionRef}).`);
    this.name = "PendingBackendError";
  }
}

/**
 * Wraps a call to a known-pending endpoint: a 404 (route doesn't exist) becomes a
 * PendingBackendError with a specific message; any other error (network, validation) passes
 * through unchanged so it isn't misreported as "not built yet."
 */
export const callPendingEndpoint = async <T>(key: PendingEndpointKey, fn: () => Promise<T>): Promise<T> => {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      throw new PendingBackendError(key);
    }
    throw err;
  }
};
