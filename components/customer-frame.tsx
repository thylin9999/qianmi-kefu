"use client";

import { CustomerChat } from "@/components/customer-chat";
import { I18nProvider, useI18n } from "@/components/i18n-provider";
import { LanguageSwitch } from "@/components/language-switch";
import { ToastProvider } from "@/components/toast-provider";
import type { Locale } from "@/lib/locale";

export function CustomerFrame({ initialLocale }: { initialLocale: Locale }) {
  return (
    <I18nProvider audience="visitor" initialLocale={initialLocale}>
      <ToastProvider>
        <CustomerFrameBody />
      </ToastProvider>
    </I18nProvider>
  );
}

function CustomerFrameBody() {
  const { t } = useI18n();

  return (
    <main className="customer-app mx-auto flex h-dvh max-h-dvh w-full max-w-3xl flex-col px-3 py-2 sm:px-4 sm:py-3">
      <header className="flex shrink-0 items-center justify-between gap-3 pb-1.5">
        <p className="text-[11px] font-medium tracking-wide text-slate-400">{t("customer.encrypted")}</p>
        <LanguageSwitch />
      </header>
      <CustomerChat />
    </main>
  );
}
