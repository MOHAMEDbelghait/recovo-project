"use client";

import { createContext, useContext, useEffect, useSyncExternalStore } from "react";
import { DEFAULT_LOCALE, isRtl, type Locale } from "@/lib/i18n/config";
import { getLocale, setLocale as persistLocale, subscribeToLocale } from "@/lib/i18n/locale-store";
import { en } from "@/lib/i18n/messages/en";
import { fr } from "@/lib/i18n/messages/fr";
import { ar } from "@/lib/i18n/messages/ar";
import { createTranslator, type Translator } from "@/lib/i18n/t";
import type { Messages } from "@/lib/i18n/messages/en";

const MESSAGES: Record<Locale, Messages> = { en, fr, ar };

interface LocaleContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  isRtl: boolean;
  t: Translator;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

export const LocaleProvider = ({ children }: { children: React.ReactNode }) => {
  // Same useSyncExternalStore shape as SessionProvider (lib/auth/session-context.tsx) — the store
  // lives in locale-store.ts, this just subscribes to it.
  const locale = useSyncExternalStore(subscribeToLocale, getLocale, () => DEFAULT_LOCALE);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = isRtl(locale) ? "rtl" : "ltr";
  }, [locale]);

  const value: LocaleContextValue = {
    locale,
    setLocale: persistLocale,
    isRtl: isRtl(locale),
    t: createTranslator(MESSAGES[locale]),
  };

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
};

export const useLocale = (): LocaleContextValue => {
  const ctx = useContext(LocaleContext);
  if (!ctx) throw new Error("useLocale must be used within a LocaleProvider");
  return ctx;
};

/** Sugar for the common case of only needing the translate function. */
export const useTranslations = (): Translator => useLocale().t;
