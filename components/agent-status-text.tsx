"use client";

import Link from "next/link";
import { useI18n } from "@/components/i18n-provider";

export function CheckingSession() {
  const { t } = useI18n();

  return (
    <main className="flex min-h-dvh items-start bg-white px-4 py-6 sm:px-6">
      <p className="text-sm text-slate-500">{t("agent.checkingSession")}</p>
    </main>
  );
}

export function AgentUnavailable() {
  const { t, tx } = useI18n();

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col bg-white px-4 py-10">
      <p className="text-sm text-slate-500">{t("agent.brand")}</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">{t("agent.blockedTitle")}</h1>
      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="text-sm leading-6 text-slate-700">{tx("还没有配置 Supabase。请把项目 URL 和 anon key 填进 .env.local，保存后重新运行 npm run dev。")}</p>
        <Link href="/agent/login" className="mt-4 inline-block text-sm text-slate-700 underline underline-offset-4">
          {t("agent.backToLogin")}
        </Link>
      </section>
    </main>
  );
}
