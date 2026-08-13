import { DEFAULT_LOCALE, LOCALES, type Locale } from "@/lib/i18n/config";

/**
 * Same tiny external-store shape as lib/auth/session.ts — persisted in localStorage, read via
 * useSyncExternalStore in locale-context.tsx so the SSR/first-hydration pass safely falls back to
 * DEFAULT_LOCALE with no useEffect + setState needed.
 */
const LOCALE_KEY = "portal:locale";

const listeners = new Set<() => void>();
export const subscribeToLocale = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const notify = () => listeners.forEach((listener) => listener());

const isLocale = (value: string | null): value is Locale =>
  value !== null && (LOCALES as readonly string[]).includes(value);

export const getLocale = (): Locale => {
  if (typeof window === "undefined") return DEFAULT_LOCALE;
  const raw = window.localStorage.getItem(LOCALE_KEY);
  return isLocale(raw) ? raw : DEFAULT_LOCALE;
};

export const setLocale = (locale: Locale): void => {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(LOCALE_KEY, locale);
  notify();
};
