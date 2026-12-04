"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signIn, type LoginState } from "@/app/agent/login/actions";
import { useI18n } from "@/components/i18n-provider";
import { LanguageSwitch } from "@/components/language-switch";
import { ThemeSwitch } from "@/components/theme-switch";

const initialState: LoginState = null;

export function LoginShell({ configError, ready = true }: { configError?: string; ready?: boolean }) {
  const { t } = useI18n();

  return (
    <main className="flex min-h-dvh items-center justify-center bg-white px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex size-9 items-center justify-center rounded-md bg-slate-950 text-sm font-semibold text-white">客</span>
            <div>
              <p className="text-xs font-medium tracking-wide text-slate-400">{t("agent.brand")}</p>
              <h1 className="text-lg font-semibold tracking-tight text-slate-950">{t("agent.loginTitle")}</h1>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <ThemeSwitch size="md" light={t("common.day")} dark={t("common.night")} label={t("common.theme")} />
            <LanguageSwitch size="md" />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm leading-6 text-slate-600">
            {t("agent.accountCreatedByControl")}
          </p>
          {ready ? (
            <LoginForm configError={configError} />
          ) : (
            <p className="mt-5 text-sm text-slate-500">{t("agent.openingLogin")}</p>
          )}
        </div>

        <p className="mt-4 text-center text-sm text-slate-500">
          <Link href="/" className="text-slate-700 underline underline-offset-4">
            {t("agent.backToCustomer")}
          </Link>
        </p>
      </div>
    </main>
  );
}

function LoginForm({ configError }: { configError?: string }) {
  const [state, formAction, pending] = useActionState(signIn, initialState);
  const error = state?.error ?? configError;
  const { t, tx } = useI18n();

  return (
    <form action={formAction} className="mt-5 space-y-4">
      {error ? (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-800">{tx(error)}</p>
      ) : null}

      <label className="block text-sm">
        <span className="mb-1 block font-medium text-slate-700">{t("agent.account")}</span>
        <input
          name="account"
          type="text"
          autoComplete="username"
          required
          placeholder={t("agent.accountPlaceholder")}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
        />
      </label>

      <label className="block text-sm">
        <span className="mb-1 block font-medium text-slate-700">{t("agent.password")}</span>
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          placeholder={t("agent.passwordPlaceholder")}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
        />
      </label>

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white disabled:cursor-wait disabled:bg-slate-400"
      >
        {pending ? t("agent.loggingIn") : t("agent.login")}
      </button>
    </form>
  );
}
