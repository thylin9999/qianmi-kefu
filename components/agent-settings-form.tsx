"use client";

import { useActionState, useEffect, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { changeAgentPassword, type ChangePasswordState } from "@/app/agent/settings/actions";
import { useI18n } from "@/components/i18n-provider";
import { LanguageSwitch } from "@/components/language-switch";
import { ThemeSwitch } from "@/components/theme-switch";
import {
  defaultAgentSettings,
  readAgentSettings,
  writeAgentSettings,
  type AgentListTimeFormat,
  type AgentSettings,
} from "@/lib/agent-settings";
import { loadAgentSettingsFromServer, saveAgentSettingsToServer } from "@/lib/agent-settings-sync";
import { playNotifySound, unlockNotifySound } from "@/lib/notify-sound";
import { getAgentClient } from "@/lib/supabase/browser";
import { QuickRepliesSection } from "@/components/quick-replies-form";
import { useToast } from "@/components/toast-provider";

export function AgentSettingsScreen({ account }: { account: string }) {
  const { t } = useI18n();

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col bg-white px-4 py-5 sm:px-6 sm:py-7">
      <header className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/agent"
            className="inline-flex h-9 items-center gap-1 rounded-full border border-slate-200 bg-white px-3 text-sm text-slate-700 shadow-sm"
          >
            <ChevronLeftIcon className="size-4 text-slate-400" />
            {t("agent.backToDesk")}
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <ThemeSwitch variant="desk" light={t("common.day")} dark={t("common.night")} label={t("common.theme")} />
            <LanguageSwitch variant="desk" />
          </div>
        </div>

        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{t("agent.settingsTitle")}</h1>
          <p className="mt-1 text-sm text-slate-500">{t("agent.settingsLead")}</p>
        </div>

        <AgentAccountMeta account={account} />

        <p className="rounded-xl border border-slate-100 bg-slate-50/80 px-4 py-3 text-sm leading-6 text-slate-600">
          {t("agent.settingsHint")}
        </p>
      </header>
      <div className="mt-6 flex flex-col gap-4">
        <AgentPreferencesForm />
        <AgentPasswordForm />
        <QuickRepliesSection />
      </div>
    </main>
  );
}

function AgentAccountMeta({ account }: { account: string }) {
  const { t } = useI18n();
  const [displayName, setDisplayName] = useState("");
  const [online, setOnline] = useState<boolean | null>(null);

  useEffect(() => {
    const supabase = getAgentClient();
    if (!supabase) {
      return;
    }

    void supabase
      .from("agent_profiles")
      .select("display_name, is_online")
      .maybeSingle()
      .then(({ data }) => {
        if (!data) {
          return;
        }

        setDisplayName(typeof data.display_name === "string" ? data.display_name : "");
        setOnline(Boolean(data.is_online));
      });
  }, []);

  const shownName = displayName.trim() || account;
  const isOnline = online === true;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[#3b6fd8] text-white">
          <HeadsetIcon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium tracking-wide text-slate-400">{t("agent.settingsAccountLabel")}</p>
          <p className="mt-0.5 truncate text-xl font-bold tracking-tight text-slate-900">{account}</p>
        </div>
      </div>
      <dl className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl bg-slate-50 px-3 py-2.5">
          <dt className="text-xs text-slate-500">{t("agent.settingsDisplayName")}</dt>
          <dd className="mt-1 truncate text-[15px] font-semibold text-slate-900">{shownName}</dd>
        </div>
        <div className="rounded-xl bg-slate-50 px-3 py-2.5">
          <dt className="text-xs text-slate-500">{t("agent.settingsOnlineState")}</dt>
          <dd className="mt-1">
            {online === null ? (
              <span className="text-[15px] text-slate-400">…</span>
            ) : (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-sm font-medium ${
                  isOnline ? "bg-[#e7f1ff] text-[#2a5cb8]" : "bg-slate-200/80 text-slate-600"
                }`}
              >
                <span className={`size-2 rounded-full ${isOnline ? "bg-[#3b6fd8]" : "bg-slate-400"}`} />
                {isOnline ? t("agent.online") : t("agent.offline")}
              </span>
            )}
          </dd>
        </div>
      </dl>
      <p className="mt-3 border-t border-slate-100 pt-3 text-xs leading-5 text-slate-400">{t("agent.settingsAccountHint")}</p>
    </section>
  );
}

function ChevronLeftIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M10 3 5 8l5 5" />
    </svg>
  );
}

function HeadsetIcon({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path strokeLinecap="round" d="M4 14v-2a8 8 0 1 1 16 0v2" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 14a2 2 0 0 0 2 2h1v-4H5a1 1 0 0 0-1 1Zm15 0a2 2 0 0 1-2 2h-1v-4h2a1 1 0 0 1 1 1Z" />
    </svg>
  );
}

export function AgentPreferencesForm() {
  const [saved, setSaved] = useState<AgentSettings>(defaultAgentSettings);
  const [draft, setDraft] = useState<AgentSettings>(defaultAgentSettings);
  const [ready, setReady] = useState(false);
  const [noticePermission, setNoticePermission] = useState<NotificationPermission | "unsupported">("default");
  const { t } = useI18n();
  const toast = useToast();

  useEffect(() => {
    async function load() {
      const local = readAgentSettings();
      setSaved(local);
      setDraft(local);
      setReady(true);
      setNoticePermission(typeof Notification === "undefined" ? "unsupported" : Notification.permission);

      const remote = await loadAgentSettingsFromServer();
      if (remote) {
        setSaved(remote);
        setDraft(remote);
      }
    }

    void load();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = writeAgentSettings(draft);
    const synced = await saveAgentSettingsToServer(next);
    setSaved(next);
    setDraft(next);
    if (synced) {
      toast.success(t("agent.saved"));
    } else {
      toast.error(t("agent.settingsSavedLocalOnly"));
    }
  }

  function cancel() {
    setDraft(saved);
  }

  function patch(partial: Partial<AgentSettings>) {
    setDraft((current) => ({ ...current, ...partial }));
  }

  return (
    <form onSubmit={submit} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-base font-semibold text-slate-900">{t("agent.settingsPreferences")}</h2>
        <span className="text-xs font-medium text-slate-400">{t("agent.settingsSubmitBlock")}</span>
      </div>

      <h3 className="mt-5 text-[15px] font-medium text-slate-800">{t("agent.sound")}</h3>
      <SettingsStack className="mt-3">
        <SettingCheck
          label={t("agent.soundCustomerOn")}
          checked={draft.soundCustomer}
          disabled={!ready}
          onChange={(checked) => patch({ soundCustomer: checked })}
        />
        <SettingCheck
          label={t("agent.soundMessageOn")}
          checked={draft.soundMessage}
          disabled={!ready}
          onChange={(checked) => patch({ soundMessage: checked })}
        />
      </SettingsStack>
      <div className="mt-4">
        <div className="flex items-center justify-between gap-4">
          <label htmlFor="notify-volume" className="text-[15px] font-medium text-slate-800">
            {t("agent.volume")}
          </label>
          <span className="text-[15px] tabular-nums text-slate-500">{draft.notifyVolume}%</span>
        </div>
        <input
          id="notify-volume"
          type="range"
          min={0}
          max={100}
          value={draft.notifyVolume}
          disabled={!ready}
          aria-label={t("agent.volumeAria")}
          onChange={(event) => patch({ notifyVolume: Number(event.target.value) })}
          onPointerUp={(event) => {
            unlockNotifySound();
            playNotifySound({ preview: true, volume: Number(event.currentTarget.value) });
          }}
          className="agent-range mt-3 h-1.5 w-full cursor-pointer disabled:cursor-not-allowed"
        />
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              unlockNotifySound();
              playNotifySound({ preview: true, kind: "customer", volume: draft.notifyVolume });
            }}
            className="h-10 rounded-md border border-slate-200 bg-white px-3 text-[15px] text-slate-700"
          >
            {t("agent.soundCustomer")} · {t("agent.previewSound")}
          </button>
          <button
            type="button"
            onClick={() => {
              unlockNotifySound();
              playNotifySound({ preview: true, kind: "message", volume: draft.notifyVolume });
            }}
            className="h-10 rounded-md border border-slate-200 bg-white px-3 text-[15px] text-slate-700"
          >
            {t("agent.soundMessage")} · {t("agent.previewSound")}
          </button>
        </div>
      </div>

      <div className="mt-5 border-t border-slate-100 pt-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-[15px] font-medium text-slate-800">{t("agent.desktopNotice")}</h3>
            <p className="mt-1 text-sm leading-6 text-slate-500">{t("agent.desktopNoticeHint")}</p>
          </div>
          {noticePermission === "granted" ? (
            <span className="shrink-0 text-[15px] text-slate-500">{t("agent.desktopNoticeOn")}</span>
          ) : (
            <button
              type="button"
              disabled={noticePermission === "denied" || noticePermission === "unsupported"}
              onClick={() => {
                if (typeof Notification === "undefined") {
                  return;
                }

                void Notification.requestPermission().then((result) => setNoticePermission(result));
              }}
              className="h-10 shrink-0 rounded-md bg-slate-950 px-3 text-[15px] font-medium text-white disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {noticePermission === "denied"
                ? t("agent.desktopNoticeDenied")
                : noticePermission === "unsupported"
                  ? t("agent.desktopNoticeMissing")
                  : t("agent.desktopNoticeAsk")}
            </button>
          )}
        </div>
        <SettingsStack className="mt-3">
          <SettingCheck
            label={t("agent.notifyDesktopCustomerOn")}
            checked={draft.notifyDesktopCustomer}
            disabled={!ready || noticePermission !== "granted"}
            onChange={(checked) => patch({ notifyDesktopCustomer: checked })}
          />
          <SettingCheck
            label={t("agent.notifyDesktopMessageOn")}
            checked={draft.notifyDesktopMessage}
            disabled={!ready || noticePermission !== "granted"}
            onChange={(checked) => patch({ notifyDesktopMessage: checked })}
          />
        </SettingsStack>
      </div>

      <div className="mt-5 border-t border-slate-100 pt-4">
        <h3 className="text-[15px] font-medium text-slate-800">{t("agent.settingsComposer")}</h3>
        <SettingsStack className="mt-3">
          <SettingCheck
            label={t("agent.composerEnterSends")}
            checked={draft.composerEnterSends}
            disabled={!ready}
            onChange={(checked) => patch({ composerEnterSends: checked })}
          />
        </SettingsStack>
        <p className="mt-2 text-sm leading-6 text-slate-500">
          {draft.composerEnterSends ? t("agent.composerEnterSendsOnHint") : t("agent.composerEnterSendsOffHint")}
        </p>
      </div>

      <div className="mt-5 border-t border-slate-100 pt-4">
        <h3 className="text-[15px] font-medium text-slate-800">{t("agent.settingsList")}</h3>
        <SettingsStack className="mt-3">
          <SettingCheck
            label={t("agent.listAlwaysVisitorId")}
            checked={draft.listAlwaysShowVisitorId}
            disabled={!ready}
            onChange={(checked) => patch({ listAlwaysShowVisitorId: checked })}
          />
        </SettingsStack>
        <label className="mt-4 block text-sm font-medium text-slate-800" htmlFor="list-time-format">
          {t("agent.listTimeFormat")}
        </label>
        <select
          id="list-time-format"
          disabled={!ready}
          value={draft.listTimeFormat}
          onChange={(event) => patch({ listTimeFormat: event.target.value as AgentListTimeFormat })}
          className="mt-2 h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-[15px] text-slate-800 outline-none focus:border-slate-400"
        >
          <option value="smart">{t("agent.listTimeSmart")}</option>
          <option value="time">{t("agent.listTimeClock")}</option>
          <option value="datetime">{t("agent.listTimeDatetime")}</option>
        </select>
      </div>

      <div className="mt-5 flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
        <button
          type="button"
          onClick={cancel}
          disabled={!ready}
          className="h-10 rounded-md border border-slate-200 bg-white px-3 text-[15px] text-slate-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {t("agent.cancel")}
        </button>
        <button
          type="submit"
          disabled={!ready}
          className="h-10 rounded-md bg-slate-950 px-3 text-[15px] font-medium text-white disabled:cursor-not-allowed disabled:opacity-60"
        >
          {t("agent.submit")}
        </button>
      </div>
    </form>
  );
}

function AgentPasswordForm() {
  const { t, tx } = useI18n();
  const toast = useToast();
  const [state, formAction, pending] = useActionState(changeAgentPassword, null as ChangePasswordState);
  const [draft, setDraft] = useState({ current: "", next: "", confirm: "" });

  useEffect(() => {
    if (state && "ok" in state) {
      setDraft({ current: "", next: "", confirm: "" });
      toast.success(t("agent.passwordChanged"));
    }

    if (state && "error" in state) {
      toast.error(tx(state.error));
    }
  }, [state, t, toast, tx]);

  return (
    <form action={formAction} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-base font-semibold text-slate-900">{t("agent.passwordChangeTitle")}</h2>
        <span className="text-xs font-medium text-slate-400">{t("agent.settingsSubmitBlock")}</span>
      </div>
      <p className="mt-2 text-sm leading-6 text-slate-500">{t("agent.passwordChangeHint")}</p>

      <label className="mt-4 block">
        <span className="text-sm font-medium text-slate-800">{t("agent.passwordCurrent")}</span>
        <input
          name="current"
          type="password"
          autoComplete="current-password"
          required
          value={draft.current}
          onChange={(event) => setDraft((current) => ({ ...current, current: event.target.value }))}
          className="mt-1.5 h-10 w-full rounded-md border border-slate-200 px-3 text-[15px] outline-none focus:border-slate-400"
        />
      </label>
      <label className="mt-3 block">
        <span className="text-sm font-medium text-slate-800">{t("agent.passwordNew")}</span>
        <input
          name="next"
          type="password"
          autoComplete="new-password"
          required
          value={draft.next}
          onChange={(event) => setDraft((current) => ({ ...current, next: event.target.value }))}
          className="mt-1.5 h-10 w-full rounded-md border border-slate-200 px-3 text-[15px] outline-none focus:border-slate-400"
        />
      </label>
      <label className="mt-3 block">
        <span className="text-sm font-medium text-slate-800">{t("agent.passwordConfirm")}</span>
        <input
          name="confirm"
          type="password"
          autoComplete="new-password"
          required
          value={draft.confirm}
          onChange={(event) => setDraft((current) => ({ ...current, confirm: event.target.value }))}
          className="mt-1.5 h-10 w-full rounded-md border border-slate-200 px-3 text-[15px] outline-none focus:border-slate-400"
        />
      </label>

      <div className="mt-5 flex items-center justify-end gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => setDraft({ current: "", next: "", confirm: "" })}
          className="h-10 rounded-md border border-slate-200 bg-white px-3 text-[15px] text-slate-700 disabled:opacity-60"
        >
          {t("agent.cancel")}
        </button>
        <button
          type="submit"
          disabled={pending}
          className="h-10 rounded-md bg-slate-950 px-3 text-[15px] font-medium text-white disabled:cursor-wait disabled:opacity-60"
        >
          {pending ? t("agent.passwordChanging") : t("agent.submit")}
        </button>
      </div>
    </form>
  );
}

function SettingsStack({ className = "", children }: { className?: string; children: ReactNode }) {
  return <div className={`flex flex-col gap-2 ${className}`}>{children}</div>;
}

function SettingCheck({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5 text-[15px] text-slate-800">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="size-4 rounded border-slate-300 text-[#3b6fd8] focus:ring-[#3b6fd8] disabled:cursor-not-allowed"
      />
      {label}
    </label>
  );
}

// keep export for legacy import name
export { AgentPreferencesForm as AgentSettingsForm };