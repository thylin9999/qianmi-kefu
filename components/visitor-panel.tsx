"use client";

import { useState, type ReactNode } from "react";
import { useI18n } from "@/components/i18n-provider";
import { formatTime } from "@/lib/chat";
import type { ConversationInbox } from "@/lib/types";
import type { MessageKey } from "@/lib/i18n/messages";

export function VisitorPanel({
  conversation,
  ipVisits = null,
  variant = "side",
}: {
  conversation: ConversationInbox | null;
  ipVisits?: number | null;
  variant?: "side" | "inline";
}) {
  const info = conversation?.visitor_info ?? {};
  const { t, intl } = useI18n();
  const [copied, setCopied] = useState(false);
  const alias = conversation?.alias_name?.trim() ?? "";
  const title = alias || conversation?.visitor_name || t("agent.panelUnselected");
  const ipText = shown(info.ip, t);
  const ipValue = info.ip?.trim() && ipVisits ? `${ipText} · ${t("agent.ipToday", { count: ipVisits })}` : ipText;
  const shell =
    variant === "side"
      ? "desk-card hidden h-full w-[280px] shrink-0 flex-col overflow-hidden lg:flex"
      : "max-h-64 shrink-0 overflow-y-auto border-b border-slate-200 bg-white lg:hidden";

  return (
    <aside className={shell}>
      <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-[#e7f1ff] text-[#3b6fd8]">
          <PersonIcon />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-slate-400">{t("agent.panelCurrent")}</p>
          <h2 className="truncate text-[15px] font-semibold text-slate-950">{title}</h2>
          {alias && conversation ? <p className="truncate text-xs text-slate-400">{conversation.visitor_name}</p> : null}
        </div>
        {conversation ? (
          <button
            type="button"
            onClick={() => {
              const lines = [
                title,
                alias ? `${t("agent.alias")}: ${alias}` : "",
                `IP: ${ipValue}`,
                `${t("agent.panelRegion")}: ${shown(info.region, t)}`,
                `${t("agent.panelUrl")}: ${shown(info.page_url, t)}`,
                `${t("agent.panelReferrer")}: ${info.referrer?.trim() ? shown(info.referrer, t) : t("common.direct")}`,
                `${t("agent.panelDevice")}: ${shown(info.device, t)}`,
                `${t("agent.panelBrowser")}: ${shown(info.browser, t)}`,
                `${t("agent.panelOs")}: ${shown(info.os, t)}`,
                `${t("agent.panelEntered")}: ${formatTime(conversation.created_at, intl)}`,
              ].filter(Boolean);
              void copyText(lines.join("\n")).then((ok) => {
                if (!ok) {
                  return;
                }

                setCopied(true);
                window.setTimeout(() => setCopied(false), 1500);
              });
            }}
            className="shrink-0 rounded-lg px-2 py-1 text-sm text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            {copied ? t("agent.copied") : t("agent.copyInfo")}
          </button>
        ) : null}
      </div>
      {conversation ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <InfoGroup title={t("agent.panelNetwork")}>
            <InfoRow label="IP" value={ipValue} />
            <InfoRow label={t("agent.panelRegion")} value={shown(info.region, t)} />
          </InfoGroup>
          <InfoGroup title={t("agent.panelVisit")}>
            <InfoRow label={t("agent.panelUrl")} value={shown(info.page_url, t)} href={info.page_url} />
            <InfoRow
              label={t("agent.panelReferrer")}
              value={info.referrer?.trim() ? shown(info.referrer, t) : t("common.direct")}
              href={info.referrer}
            />
          </InfoGroup>
          <InfoGroup title={t("agent.panelDevice")}>
            <InfoRow label={t("agent.panelDevice")} value={shown(info.device, t)} />
            <InfoRow label={t("agent.panelBrowser")} value={shown(info.browser, t)} />
            <InfoRow label={t("agent.panelOs")} value={shown(info.os, t)} />
            <InfoRow label={t("agent.panelLanguage")} value={shown(info.language, t)} />
            <InfoRow label={t("agent.panelTimezone")} value={shown(info.timezone, t)} />
            <InfoRow label={t("agent.panelScreen")} value={shown(info.screen, t)} />
            <InfoRow label={t("agent.panelViewport")} value={shown(info.viewport, t)} />
          </InfoGroup>
          <InfoGroup title={t("agent.panelTime")}>
            <InfoRow label={t("agent.panelEntered")} value={formatTime(conversation.created_at, intl)} />
          </InfoGroup>
        </div>
      ) : (
        <p className="px-5 py-8 text-[15px] leading-7 text-slate-400">{t("agent.panelEmpty")}</p>
      )}
    </aside>
  );
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.left = "-9999px";
    document.body.append(area);
    area.select();
    const copied = document.execCommand("copy");
    area.remove();
    return copied;
  }
}

function PersonIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-6" fill="currentColor" aria-hidden="true">
      <circle cx="12" cy="8" r="3.2" />
      <path d="M5.4 19.2c.7-3.1 2.9-4.8 6.6-4.8s5.9 1.7 6.6 4.8a1 1 0 0 1-1 1.2H6.4a1 1 0 0 1-1-1.2Z" />
    </svg>
  );
}

function shown(value: string | undefined, t: (key: MessageKey) => string) {
  const text = value?.trim() ?? "";

  if (!text) {
    return t("common.none");
  }

  if (text === "手机") {
    return t("common.phone");
  }

  if (text === "电脑") {
    return t("common.computer");
  }

  if (text === "未知系统") {
    return t("common.unknownOs");
  }

  if (text === "未知浏览器") {
    return t("common.unknownBrowser");
  }

  if (text === "本地网络") {
    return t("common.localNetwork");
  }

  if (text === "直接访问") {
    return t("common.direct");
  }

  return text;
}

function InfoGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-b border-slate-100 px-5 py-4 last:border-b-0">
      <h3 className="text-xs font-medium text-[#2a5cb8]">{title}</h3>
      <dl className="mt-3 flex flex-col gap-3">{children}</dl>
    </section>
  );
}

function InfoRow({ label, value, href }: { label: string; value?: string; href?: string }) {
  const text = value?.trim() ? value : "";
  const link = href && /^https?:\/\//.test(href) ? href : "";

  return (
    <div>
      <dt className="text-xs leading-4 text-slate-400">{label}</dt>
      <dd className="mt-0.5 break-all text-[15px] leading-6 text-slate-800">
        {link ? (
          <a href={link} target="_blank" rel="noreferrer" className="text-sky-700 underline decoration-sky-200 underline-offset-2">
            {text}
          </a>
        ) : (
          text
        )}
      </dd>
    </div>
  );
}
