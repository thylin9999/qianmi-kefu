"use client";

import { useState } from "react";
import { LOCALES, type Locale } from "@/lib/locale";
import { useI18n } from "@/components/i18n-provider";

const labels: Record<Locale, string> = {
  "zh-Hans": "简体",
  "zh-Hant": "繁體",
  en: "EN",
};

export function LanguageSwitch({
  className = "",
  size = "sm",
  variant = "plain",
}: {
  className?: string;
  size?: "sm" | "md";
  variant?: "plain" | "desk";
}) {
  const { locale, setLocale, t } = useI18n();
  const [open, setOpen] = useState(false);

  if (variant === "desk") {
    return (
      <div className={`relative ${className}`}>
        <button
          type="button"
          aria-expanded={open}
          aria-label={t("common.language")}
          onClick={() => setOpen((current) => !current)}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3 text-sm text-slate-600 shadow-sm"
        >
          <GlobeIcon className="size-5" />
          {labels[locale]}
          <ChevronIcon className="size-4 text-slate-400" />
        </button>
        {open ? (
          <div className="absolute right-0 top-full z-30 mt-1 w-28 rounded-xl bg-white p-1 shadow-lg">
            {LOCALES.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => {
                  setLocale(item);
                  setOpen(false);
                }}
                className={`block w-full rounded-lg px-3 py-2 text-left text-sm ${
                  item === locale ? "bg-[#e7f1ff] font-medium text-[#2a5cb8]" : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                {labels[item]}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label={t("common.language")}
      className={`inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 ${className}`}
    >
      {LOCALES.map((item) => {
        const selected = item === locale;

        return (
          <button
            key={item}
            type="button"
            aria-pressed={selected}
            onClick={() => setLocale(item)}
            className={`rounded px-2 py-1 font-medium ${size === "md" ? "text-sm" : "text-xs"} ${
              selected ? "theme-chip bg-white text-slate-950 shadow-sm" : "text-slate-500 hover:text-slate-900"
            }`}
          >
            {labels[item]}
          </button>
        );
      })}
    </div>
  );
}

function GlobeIcon({ className = "size-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <circle cx="8" cy="8" r="6" />
      <path d="M2 8h12M8 2c1.8 1.8 1.8 10.2 0 12M8 2c-1.8 1.8-1.8 10.2 0 12" />
    </svg>
  );
}

function ChevronIcon({ className = "size-3 text-slate-400" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 6.5 8 10l4-3.5" />
    </svg>
  );
}
