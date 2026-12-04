export const THEMES = ["light", "dark"] as const;

export type ThemeName = (typeof THEMES)[number];
export type ThemeAudience = "agent" | "control";

const storageKeys: Record<ThemeAudience, string> = {
  agent: "kefu-theme-agent",
  control: "kefu-theme-control",
};

export function parseTheme(value: string | null | undefined): ThemeName {
  return value === "dark" ? "dark" : "light";
}

export function readTheme(audience: ThemeAudience): ThemeName {
  if (typeof window === "undefined") {
    return "light";
  }

  return parseTheme(window.localStorage.getItem(storageKeys[audience]));
}

export function writeTheme(audience: ThemeAudience, theme: ThemeName) {
  window.localStorage.setItem(storageKeys[audience], theme);
}
