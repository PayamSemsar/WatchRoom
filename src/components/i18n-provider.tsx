"use client";

import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { directionFor, type Locale } from "@/lib/i18n/config";
import type { Messages } from "@/lib/i18n";

interface I18nContextValue {
  locale: Locale;
  messages: Messages;
  dir: "rtl" | "ltr";
}

const I18nContext = createContext<I18nContextValue | null>(null);

const LOCALE_STORAGE_KEY = "watchroom.locale";

export function I18nProvider({
  locale,
  messages,
  children,
}: {
  locale: Locale;
  messages: Messages;
  children: ReactNode;
}) {
  const value = useMemo<I18nContextValue>(
    () => ({ locale, messages, dir: directionFor(locale) }),
    [locale, messages],
  );

  // Keep localStorage in sync with the server-rendered locale so the choice
  // survives even if the cookie is cleared by the browser.
  useEffect(() => {
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // Storage can be blocked (private mode); cookie still works.
    }
  }, [locale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const context = useContext(I18nContext);
  if (!context) {
    throw new Error("useI18n must be used inside I18nProvider");
  }
  return context;
}
