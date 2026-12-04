"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { catalogs, zhHans, type MessageKey } from "@/lib/i18n/messages";
import {
  htmlLang,
  intlLocale,
  localeStorageKey,
  parseLocale,
  writeLocale,
  type Locale,
  type LocaleAudience,
} from "@/lib/locale";

type I18nValue = {
  locale: Locale;
  intl: string;
  setLocale: (locale: Locale) => void;
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
  tx: (source: string) => string;
};

const I18nContext = createContext<I18nValue | null>(null);

const sourceKeys = new Map<string, MessageKey>(
  (Object.keys(zhHans) as MessageKey[]).map((key) => [zhHans[key], key]),
);

function fill(template: string, vars?: Record<string, string | number>) {
  if (!vars) {
    return template;
  }

  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = vars[name];
    return value === undefined ? match : String(value);
  });
}

export function I18nProvider({
  audience,
  initialLocale = "zh-Hans",
  children,
}: {
  audience: LocaleAudience;
  initialLocale?: Locale;
  children: ReactNode;
}) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);

  const setLocale = useCallback(
    (next: Locale) => {
      writeLocale(audience, next);
      setLocaleState(next);
    },
    [audience],
  );

  useEffect(() => {
    const stored = window.localStorage.getItem(localeStorageKey(audience));

    if (!stored) {
      writeLocale(audience, initialLocale);
      return;
    }

    const parsed = parseLocale(stored);

    if (parsed !== initialLocale) {
      setLocaleState(parsed);
      writeLocale(audience, parsed);
    }
  }, [audience, initialLocale]);

  useEffect(() => {
    document.documentElement.lang = htmlLang(locale);
  }, [locale]);

  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key !== localeStorageKey(audience) || !event.newValue) {
        return;
      }

      setLocaleState(parseLocale(event.newValue));
    }

    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [audience]);

  const value = useMemo<I18nValue>(() => {
    const catalog = catalogs[locale];

    return {
      locale,
      intl: intlLocale(locale),
      setLocale,
      t: (key, vars) => fill(catalog[key], vars),
      tx: (source) => {
        const key = sourceKeys.get(source);

        if (key) {
          return catalog[key];
        }

        const prefix = "登录没有成功：";

        if (source.startsWith(prefix)) {
          return fill(catalog["error.loginFailed"], { detail: source.slice(prefix.length) });
        }

        return source;
      },
    };
  }, [locale, setLocale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const value = useContext(I18nContext);

  if (!value) {
    throw new Error("useI18n must be used inside I18nProvider");
  }

  return value;
}
