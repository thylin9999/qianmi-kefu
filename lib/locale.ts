export const LOCALES = ["zh-Hans", "zh-Hant", "en"] as const;

export type Locale = (typeof LOCALES)[number];
export type LocaleAudience = "visitor" | "agent";

export const VISITOR_LOCALE_COOKIE = "kefu-locale-visitor";
export const AGENT_LOCALE_COOKIE = "kefu-locale-agent";

export function parseLocale(value: string | null | undefined): Locale {
  if (value === "zh-Hant" || value === "en" || value === "zh-Hans") {
    return value;
  }

  return "zh-Hans";
}

export function localeCookieName(audience: LocaleAudience) {
  return audience === "visitor" ? VISITOR_LOCALE_COOKIE : AGENT_LOCALE_COOKIE;
}

export function localeStorageKey(audience: LocaleAudience) {
  return audience === "visitor" ? "kefu-locale-visitor" : "kefu-locale-agent";
}

export function htmlLang(locale: Locale) {
  if (locale === "zh-Hant") {
    return "zh-Hant";
  }

  if (locale === "en") {
    return "en";
  }

  return "zh-CN";
}

export function intlLocale(locale: Locale) {
  if (locale === "zh-Hant") {
    return "zh-Hant";
  }

  if (locale === "en") {
    return "en";
  }

  return "zh-CN";
}

export function writeLocale(audience: LocaleAudience, locale: Locale) {
  window.localStorage.setItem(localeStorageKey(audience), locale);
  document.cookie = `${localeCookieName(audience)}=${locale}; path=/; max-age=31536000; samesite=lax`;
}
