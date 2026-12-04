import { cookies } from "next/headers";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { I18nProvider } from "@/components/i18n-provider";
import { ThemeProvider } from "@/components/theme-provider";
import { ToastProvider } from "@/components/toast-provider";
import { AGENT_LOCALE_COOKIE, parseLocale } from "@/lib/locale";

export default function AgentLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <I18nProvider audience="agent">
          <ThemeProvider audience="agent">
            <ToastProvider>{children}</ToastProvider>
          </ThemeProvider>
        </I18nProvider>
      }
    >
      <AgentLocale>{children}</AgentLocale>
    </Suspense>
  );
}

async function AgentLocale({ children }: { children: ReactNode }) {
  await connection();
  const store = await cookies();

  return (
    <I18nProvider audience="agent" initialLocale={parseLocale(store.get(AGENT_LOCALE_COOKIE)?.value)}>
      <ThemeProvider audience="agent">
        <ToastProvider>{children}</ToastProvider>
      </ThemeProvider>
    </I18nProvider>
  );
}
