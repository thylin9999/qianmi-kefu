"use client";

import { useTheme } from "@/components/theme-provider";
import type { ThemeName } from "@/lib/theme";

export function ThemeSwitch({
  size = "md",
  light = "白天",
  dark = "黑夜",
  label = "外观",
  variant = "plain",
}: {
  size?: "sm" | "md";
  light?: string;
  dark?: string;
  label?: string;
  variant?: "plain" | "control" | "desk";
}) {
  const { theme, setTheme } = useTheme();
  const options: { id: ThemeName; name: string }[] = [
    { id: "light", name: light },
    { id: "dark", name: dark },
  ];

  if (variant === "desk") {
    return (
      <div role="group" aria-label={label} className="inline-flex items-center rounded-full bg-white p-1 shadow-sm">
        {options.map((item) => {
          const selected = item.id === theme;

          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={selected}
              onClick={() => setTheme(item.id)}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-sm font-medium ${
                selected ? "bg-[#e7f1ff] text-[#2a5cb8]" : "text-slate-500 hover:text-slate-800"
              }`}
            >
              {item.id === "light" ? <SunIcon className="size-5" /> : <MoonIcon className="size-5" />}
              {item.name}
            </button>
          );
        })}
      </div>
    );
  }

  if (variant === "control") {
    return (
      <div role="group" aria-label={label} className="inline-flex items-center rounded-full bg-white p-1 shadow-sm">
        {options.map((item) => {
          const selected = item.id === theme;

          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={selected}
              onClick={() => setTheme(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium ${
                selected ? "bg-[#3b6fd8] text-white shadow-sm" : "text-slate-500 hover:text-slate-800"
              }`}
            >
              {item.id === "light" ? <SunIcon className="size-5" /> : <MoonIcon className="size-5" />}
              {item.name}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div role="group" aria-label={label} className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5">
      {options.map((item) => {
        const selected = item.id === theme;

        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={selected}
            onClick={() => setTheme(item.id)}
            className={`rounded px-2 py-1 font-medium ${size === "md" ? "text-sm" : "text-xs"} ${
              selected ? "theme-chip bg-white text-slate-950 shadow-sm" : "text-slate-500 hover:text-slate-900"
            }`}
          >
            {item.name}
          </button>
        );
      })}
    </div>
  );
}

function SunIcon({ className = "size-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <circle cx="8" cy="8" r="2.4" />
      <path strokeLinecap="round" d="M8 1.8v1.4M8 12.8v1.4M1.8 8h1.4M12.8 8h1.4M3.4 3.4l1 1M11.6 11.6l1 1M12.6 3.4l-1 1M4.4 11.6l-1 1" />
    </svg>
  );
}

function MoonIcon({ className = "size-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path strokeLinejoin="round" d="M10.2 2.4a4.8 4.8 0 1 0 3.4 8.2 4.2 4.2 0 0 1-3.4-8.2Z" />
    </svg>
  );
}
