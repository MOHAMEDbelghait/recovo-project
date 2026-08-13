import type { SessionUser } from "@/types/user";

/**
 * The backend has no GET /auth/me (see backend/backend-suggestions.md #1), so the user object
 * returned once at login is cached here for rendering only. This is NEVER proof of a valid
 * session — every protected page still depends on its real (httpOnly-cookie-backed) data calls
 * succeeding. A 401 from any call clears this cache (see lib/api/client.ts's unauthorized
 * handler) and the app redirects to /login.
 */
const SESSION_KEY = "portal:session";

// Tiny pub-sub so session-context.tsx can read this via useSyncExternalStore instead of an
// effect + setState (see hooks/use-has-mounted.ts for the same rationale) — save/clear notify
// subscribers directly, no separate "sync into React state" step needed.
const listeners = new Set<() => void>();
export const subscribeToSession = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const notify = () => listeners.forEach((listener) => listener());

export const saveSession = (user: SessionUser): void => {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(SESSION_KEY, JSON.stringify(user));
  notify();
};

// Caches the last parsed result keyed by the raw string it came from, so repeated calls return
// the exact same object reference when localStorage hasn't actually changed. This is required by
// useSyncExternalStore's contract (session-context.tsx reads this as its getSnapshot): a
// getSnapshot that returns a new object every call — as a naive `JSON.parse` here would — makes
// React treat the value as "changed" on every single render, which cascades into an infinite
// render loop (any effect with `user` in its dependency array, e.g. the post-login redirect,
// re-fires forever instead of running once).
let cachedRaw: string | null = null;
let cachedUser: SessionUser | null = null;

export const getSession = (): SessionUser | null => {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(SESSION_KEY);
  if (raw === cachedRaw) return cachedUser;

  cachedRaw = raw;
  if (!raw) {
    cachedUser = null;
    return null;
  }
  try {
    cachedUser = JSON.parse(raw) as SessionUser;
  } catch {
    cachedUser = null;
  }
  return cachedUser;
};

export const clearSession = (): void => {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(SESSION_KEY);
  notify();
};
