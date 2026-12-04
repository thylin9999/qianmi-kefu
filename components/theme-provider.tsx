"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { readTheme, writeTheme, type ThemeAudience, type ThemeName } from "@/lib/theme";

type ThemeContextValue = {
  theme: ThemeName;
  setTheme: (theme: ThemeName) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function useTheme() {
  const value = useContext(ThemeContext);

  if (!value) {
    throw new Error("外观开关需要放在对应的页面里。");
  }

  return value;
}

export function ThemeProvider({ audience, children }: { audience: ThemeAudience; children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeName>("light");

  useEffect(() => {
    setThemeState(readTheme(audience));
  }, [audience]);

  function setTheme(next: ThemeName) {
    setThemeState(next);
    writeTheme(audience, next);
  }

  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
      <div
        className={`${audience === "agent" ? "agent-app " : audience === "control" ? "control-app " : ""}${audience === "agent" && theme !== "dark" ? "bg-white " : ""}${theme === "dark" ? "dark " : ""}min-h-dvh`}
      >
        {children}
      </div>
    </ThemeContext.Provider>
  );
}
