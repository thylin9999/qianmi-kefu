"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { statOf, useControl, type AgentRow, type ControlActivity } from "@/components/control/shell";
import { controlButtonSecondary } from "@/components/control/page-frame";
import { ClientOnly } from "@/components/client-only";

export function ControlDashboard() {
  const { account, agents, stats, waitingCount, recentActivity, lastSyncedAt, refreshPage, refreshing } = useControl();
  const onlineAgents = agents.filter((agent) => agent.is_online && !agent.disabled);
  const disabledCount = agents.filter((agent) => agent.disabled).length;
  const offlineCount = Math.max(0, agents.length - onlineAgents.length - disabledCount);
  const active = sum(agents, (agent) => statOf(stats, agent.id).active_count);
  const today = sum(agents, (agent) => statOf(stats, agent.id).today_receptions);
  const rows = agents
    .map((agent) => ({
      id: agent.id,
      name: agent.internal_name?.trim() || agent.display_name,
      account: agent.account,
      value: statOf(stats, agent.id).active_count,
    }))
    .sort((left, right) => right.value - left.value || left.name.localeCompare(right.name, "zh-CN"));
  const max = Math.max(1, ...rows.map((row) => row.value));
  const todayRows = agents
    .map((agent) => ({
      id: agent.id,
      name: agent.internal_name?.trim() || agent.display_name,
      value: statOf(stats, agent.id).today_receptions,
    }))
    .sort((left, right) => right.value - left.value || left.name.localeCompare(right.name, "zh-CN"));
  const todayMax = Math.max(1, ...todayRows.map((row) => row.value));

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-6 pt-2 md:px-6 md:pb-8 md:pt-3">
      <section className="grid shrink-0 gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
        <GreetingCard account={account} waitingCount={waitingCount} onlineCount={onlineAgents.length} syncedAt={lastSyncedAt} />
        <QuickLinksRow onRefresh={() => void refreshPage()} refreshing={refreshing} />
      </section>

      <div className="grid shrink-0 grid-cols-2 gap-3 xl:grid-cols-4">
        <Metric label="待接待" value={waitingCount} tone="metric-peach" icon="chat" />
        <Metric label="当前接待" value={active} tone="metric-blue" icon="headset" />
        <Metric label="今日接待" value={today} tone="metric-lilac" icon="calendar" />
        <Metric label="在线" value={onlineAgents.length} tone="metric-mint" icon="signal" />
      </div>

      <div className="grid shrink-0 gap-4 lg:grid-cols-2">
        <section className="flex min-h-[220px] flex-col rounded-2xl border border-slate-200/90 bg-white px-5 py-5 shadow-[0_8px_24px_rgba(59,111,216,0.06)]">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-800">
            <BarsIcon />
            今日接待
          </h2>
          <p className="mt-1 text-sm text-slate-400">按客服统计今天接入的会话次数。</p>
          {todayRows.length === 0 ? <p className="mt-4 text-[15px] text-slate-400">还没有客服。</p> : null}
          <ul className="mt-4 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1">
            {todayRows.map((row) => (
              <li key={row.id}>
                <div className="flex items-baseline justify-between gap-3 text-[15px]">
                  <span className="min-w-0 truncate font-medium text-slate-800">{row.name}</span>
                  <span className="shrink-0 tabular-nums text-slate-500">{row.value}</span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-[#8b7cf6]"
                    style={{ width: `${row.value === 0 ? 0 : Math.max(8, (row.value / todayMax) * 100)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="flex min-h-[220px] flex-col rounded-2xl border border-slate-200/90 bg-white px-5 py-5 shadow-[0_8px_24px_rgba(59,111,216,0.06)]">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-800">
            <PulseIcon />
            最近动态
          </h2>
          <p className="mt-1 text-sm text-slate-400">按会话更新时间排列。</p>
          {recentActivity.length === 0 ? <p className="mt-4 text-[15px] text-slate-400">还没有进线记录。</p> : null}
          <ul className="mt-4 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
            {recentActivity.map((item) => (
              <ActivityItem key={item.id} item={item} />
            ))}
          </ul>
        </section>
      </div>

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
        <section className="flex min-h-0 flex-col rounded-2xl border border-slate-200/90 bg-white px-5 py-5 shadow-[0_8px_24px_rgba(59,111,216,0.06)]">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-800">
            <BarsIcon />
            客服状态
          </h2>
          <Split
            parts={[
              { label: "在线", value: onlineAgents.length, className: "bg-[#3b6fd8]" },
              { label: "离线", value: offlineCount, className: "bg-slate-300" },
              { label: "停用", value: disabledCount, className: "bg-rose-500" },
            ]}
          />
          <ul className="mt-4 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
            {onlineAgents.length === 0 ? <li className="text-[15px] text-slate-400">没有客服在线。</li> : null}
            {onlineAgents.map((agent) => (
              <li key={agent.id} className="rounded-xl bg-[#eef5ff] px-3 py-2.5 text-[15px] text-slate-700">
                <span className="font-medium text-slate-800">{agent.internal_name?.trim() || agent.display_name}</span>
                <span className="text-slate-400"> · {statOf(stats, agent.id).active_count}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="flex min-h-0 flex-col rounded-2xl border border-slate-200/90 bg-white px-5 py-5 shadow-[0_8px_24px_rgba(59,111,216,0.06)]">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-800">
            <PeopleIcon />
            当前接待
          </h2>
          <p className="mt-1 text-sm text-slate-400">每位客服与正在开着的会话。</p>
          {rows.length === 0 ? <p className="mt-4 text-[15px] text-slate-400">还没有客服。</p> : null}
          <ul className="mt-4 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-1">
            {rows.map((row) => (
              <li key={row.id}>
                <div className="flex items-baseline justify-between gap-3 text-[15px]">
                  <span className="min-w-0 truncate font-medium text-slate-800">
                    {row.name}
                    <span className="ml-3 font-normal text-slate-400">{row.account}</span>
                  </span>
                  <span className="shrink-0 tabular-nums text-slate-500">{row.value}</span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-[#3b6fd8]"
                    style={{ width: `${row.value === 0 ? 0 : Math.max(8, (row.value / max) * 100)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

export function ControlData() {
  const { ready, agents, stats } = useControl();

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col px-4 pb-6 pt-2 md:px-6 md:pb-8 md:pt-3">
      <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_8px_24px_rgba(59,111,216,0.06)]">
        <div className="shrink-0 border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-950">客服接待</h2>
          <p className="mt-1 text-sm text-slate-500">每位客服的当前、今日、累计和发出的消息。</p>
        </div>
        {!ready ? <p className="px-5 py-8 text-sm text-slate-500">正在加载…</p> : null}
        {ready && agents.length === 0 ? <p className="px-5 py-12 text-center text-sm text-slate-500">还没有客服。</p> : null}
        {agents.length > 0 ? (
          <div className="min-h-0 flex-1 overflow-auto">
            <table className="w-full min-w-[720px] text-left text-[15px]">
              <thead className="sticky top-0 bg-slate-50 text-sm text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">客户昵称</th>
                  <th className="px-3 py-3 font-medium">账号</th>
                  <th className="px-3 py-3 font-medium">状态</th>
                  <th className="px-3 py-3 text-right font-medium">当前接待</th>
                  <th className="px-3 py-3 text-right font-medium">今日接待</th>
                  <th className="px-3 py-3 text-right font-medium">累计接待</th>
                  <th className="px-5 py-3 text-right font-medium">发出消息</th>
                </tr>
              </thead>
              <tbody>
                {agents.map((agent) => {
                  const stat = statOf(stats, agent.id);

                  return (
                    <tr key={agent.id} className="border-t border-slate-100">
                      <td className="px-5 py-3.5 font-medium text-slate-950">
                        {agent.display_name}
                        {agent.internal_name?.trim() ? <span className="ml-2 font-normal text-slate-400">{agent.internal_name}</span> : null}
                      </td>
                      <td className="px-3 py-3.5 text-slate-500">{agent.account}</td>
                      <td className="px-3 py-3.5">
                        <Status agent={agent} />
                      </td>
                      <td className="px-3 py-3.5 text-right tabular-nums">{stat.active_count}</td>
                      <td className="px-3 py-3.5 text-right tabular-nums">{stat.today_receptions}</td>
                      <td className="px-3 py-3.5 text-right tabular-nums">{stat.total_receptions}</td>
                      <td className="px-5 py-3.5 text-right tabular-nums">{stat.sent_messages}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
    </div>
  );
}

function sum(agents: AgentRow[], pick: (agent: AgentRow) => number) {
  return agents.reduce((total, agent) => total + pick(agent), 0);
}

function GreetingCard({
  account,
  waitingCount,
  onlineCount,
  syncedAt,
}: {
  account: string;
  waitingCount: number;
  onlineCount: number;
  syncedAt: number | null;
}) {
  const title = account || "管理员";
  const statsLine = (
    <p className="mt-2 text-[15px] text-slate-600">
      {onlineCount} 人在线 · {waitingCount} 人待接待
      {syncedAt ? <span className="text-slate-400"> · 数据更新于 {formatClock(syncedAt)}</span> : null}
    </p>
  );

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white px-5 py-4 shadow-[0_8px_24px_rgba(59,111,216,0.06)]">
      <ClientOnly
        fallback={
          <>
            <p className="text-sm text-slate-500">&nbsp;</p>
            <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-900">你好，{title}</h2>
            {statsLine}
          </>
        }
      >
        <GreetingCardClock account={title} statsLine={statsLine} />
      </ClientOnly>
    </div>
  );
}

function GreetingCardClock({ account, statsLine }: { account: string; statsLine: ReactNode }) {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
  }, []);

  const hour = now?.getHours() ?? 12;
  const greet = !now ? "你好" : hour < 12 ? "上午好" : hour < 18 ? "下午好" : "晚上好";
  const dateLine = now
    ? new Intl.DateTimeFormat("zh-CN", {
        year: "numeric",
        month: "long",
        day: "numeric",
        weekday: "short",
      }).format(now)
    : "";

  return (
    <>
      <p className="text-sm text-slate-500">{dateLine}</p>
      <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-900">
        {greet}，{account}
      </h2>
      {statsLine}
    </>
  );
}

function QuickLinksRow({ onRefresh, refreshing }: { onRefresh: () => void; refreshing: boolean }) {
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:max-w-xl">
      <QuickLink href="/" target="_blank" label="客户聊天页" hint="新窗口打开" />
      <QuickLink href="/agent/login" target="_blank" label="客服登录" hint="接待入口" />
      <button type="button" onClick={onRefresh} disabled={refreshing} className={`${controlButtonSecondary} w-full text-left`}>
        <span className="block font-medium text-slate-800">{refreshing ? "正在刷新…" : "刷新工作台"}</span>
        <span className="mt-0.5 block text-xs text-slate-500">同步最新数据</span>
      </button>
    </div>
  );
}

function QuickLink({ href, label, hint, target }: { href: string; label: string; hint: string; target?: string }) {
  return (
    <Link
      href={href}
      target={target}
      rel={target === "_blank" ? "noreferrer" : undefined}
      className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-left shadow-sm transition hover:border-[#c5daf8] hover:bg-[#f8fbff]"
    >
      <span className="block text-[15px] font-medium text-slate-800">{label}</span>
      <span className="mt-0.5 block text-xs text-slate-500">{hint}</span>
    </Link>
  );
}

function ActivityItem({ item }: { item: ControlActivity }) {
  const title =
    item.status === "waiting"
      ? `${item.visitor_name} 等待接入`
      : `${item.visitor_name} 对话中${item.agent_name ? ` · ${item.agent_name}` : ""}`;

  return (
    <li className="flex items-start gap-3 rounded-xl bg-slate-50 px-3 py-2.5">
      <span
        className={`mt-1.5 size-2 shrink-0 rounded-full ${item.status === "waiting" ? "bg-amber-500" : "bg-[#3b6fd8]"}`}
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] text-slate-800">{title}</p>
        <p className="mt-0.5 text-xs tabular-nums text-slate-400">{formatActivityTime(item.updated_at)}</p>
      </div>
    </li>
  );
}

function formatClock(ms: number) {
  return new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date(ms));
}

function formatActivityTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function PulseIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-6 text-[#3b6fd8]" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path strokeLinecap="round" d="M4 13h2l2-5 4 10 2-5h6" />
    </svg>
  );
}

function Metric({
  label,
  value,
  tone,
  icon,
}: {
  label: string;
  value: number;
  tone: string;
  icon: "chat" | "headset" | "calendar" | "signal";
}) {
  return (
    <article className={`metric-card flex items-center gap-4 px-5 py-4 ${tone}`}>
      <CardWave />
      <MetricIcon name={icon} />
      <span className="relative z-10">
        <span className="block text-sm text-slate-500">{label}</span>
        <span className="mt-0.5 block text-3xl font-semibold tabular-nums tracking-tight text-slate-800">{value}</span>
      </span>
    </article>
  );
}

function CardWave() {
  return (
    <svg className="metric-wave pointer-events-none absolute inset-x-0 bottom-0 h-16 w-full" viewBox="0 0 240 64" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 36c40-22 70 8 110-6 28-10 58-4 130-18v52H0V36Z" fill="white" fillOpacity="0.45" />
    </svg>
  );
}

function MetricIcon({ name }: { name: "chat" | "headset" | "calendar" | "signal" }) {
  const common = "relative z-10 size-12 shrink-0";

  if (name === "chat") {
    return (
      <svg viewBox="0 0 48 48" className={common} aria-hidden="true">
        <rect x="4" y="6" width="40" height="36" rx="12" fill="#fff" fillOpacity="0.72" />
        <path fill="#f5a04a" d="M15 16.5h18a3 3 0 0 1 3 3v8.2a3 3 0 0 1-3 3H20.2L15 34.5v-3.8h-.2a3 3 0 0 1-3-3v-8.2a3 3 0 0 1 3-3Z" />
      </svg>
    );
  }

  if (name === "headset") {
    return (
      <svg viewBox="0 0 48 48" className={common} aria-hidden="true">
        <rect x="4" y="6" width="40" height="36" rx="12" fill="#fff" fillOpacity="0.72" />
        <path fill="#4c8fe0" d="M24 14a8 8 0 0 0-8 8v1.2A2.2 2.2 0 0 0 18 25.4h1.2v-3.2A4.8 4.8 0 0 1 28.8 22.2v3.2H30a2.2 2.2 0 0 0 2-2.2V22a8 8 0 0 0-8-8Z" />
        <path fill="#4c8fe0" d="M17.2 26.2h2v4.2a1.4 1.4 0 0 1-1.4 1.4h-.4a1.6 1.6 0 0 1-1.6-1.6v-2.4a1.6 1.6 0 0 1 1.4-1.6Zm11.6 0h2a1.6 1.6 0 0 1 1.6 1.6v2.4a1.6 1.6 0 0 1-1.6 1.6h-.4a1.4 1.4 0 0 1-1.4-1.4v-4.2Z" />
      </svg>
    );
  }

  if (name === "calendar") {
    return (
      <svg viewBox="0 0 48 48" className={common} aria-hidden="true">
        <rect x="4" y="6" width="40" height="36" rx="12" fill="#fff" fillOpacity="0.72" />
        <rect x="15" y="16" width="18" height="16" rx="3" fill="#8b7cf6" />
        <path stroke="#8b7cf6" strokeWidth="2" strokeLinecap="round" d="M19 14.5v4M29 14.5v4" />
        <path stroke="#fff" strokeWidth="1.8" strokeLinecap="round" d="M18.5 24.5h11M21.5 21.2v6.2" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 48 48" className={common} aria-hidden="true">
      <rect x="4" y="6" width="40" height="36" rx="12" fill="#fff" fillOpacity="0.72" />
      <path fill="none" stroke="#3dbe7a" strokeWidth="2.4" strokeLinecap="round" d="M16 27.5a8 8 0 0 1 16 0" />
      <path fill="none" stroke="#3dbe7a" strokeWidth="2.4" strokeLinecap="round" d="M19.2 27.5a4.8 4.8 0 0 1 9.6 0" />
      <circle cx="24" cy="30.5" r="1.7" fill="#3dbe7a" />
    </svg>
  );
}

function BarsIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-6 text-[#3b6fd8]" fill="currentColor" aria-hidden="true">
      <rect x="3" y="12" width="4" height="8" rx="1.2" />
      <rect x="10" y="7" width="4" height="13" rx="1.2" />
      <rect x="17" y="3" width="4" height="17" rx="1.2" />
    </svg>
  );
}

function PeopleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-6 text-[#3b6fd8]" fill="currentColor" aria-hidden="true">
      <circle cx="9" cy="8" r="3" />
      <path d="M3.4 18.6c.5-2.8 2.6-4.2 5.6-4.2s5.1 1.4 5.6 4.2a.8.8 0 0 1-.8 1H4.2a.8.8 0 0 1-.8-1Z" />
      <circle cx="16.6" cy="8.6" r="2.2" />
      <path d="M15.2 14.8c1.4.3 2.5 1.2 3 2.8.2.6-.2 1.2-.8 1.2h-1.6c-.2-1.4-.8-2.6-1.6-3.4.3-.2.7-.4 1-.6Z" />
    </svg>
  );
}

function Split({ parts }: { parts: { label: string; value: number; className: string }[] }) {
  const total = parts.reduce((count, part) => count + part.value, 0);

  return (
    <div className="mt-4 shrink-0">
      <div className="flex h-2 overflow-hidden rounded-full bg-slate-100">
        {total === 0
          ? null
          : parts.map((part) =>
              part.value === 0 ? null : <div key={part.label} className={part.className} style={{ width: `${(part.value / total) * 100}%` }} />,
            )}
      </div>
      <ul className="mt-3 flex flex-col gap-1 text-sm text-slate-600">
        {parts.map((part) => (
          <li key={part.label} className="inline-flex items-center gap-1.5">
            <span className={`size-1.5 rounded-full ${part.className}`} />
            {part.label} {part.value}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Status({
  agent,
}: {
  agent: { disabled: boolean; is_online: boolean };
}) {
  const label = agent.disabled ? "已停用" : agent.is_online ? "在线" : "离线";
  const tone = agent.disabled
    ? "bg-slate-100 text-slate-500"
    : agent.is_online
      ? "bg-[#e7f1ff] text-[#2a5cb8]"
      : "bg-slate-100 text-slate-600";

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-sm font-medium ${tone}`}>
      {!agent.disabled && agent.is_online ? <span className="size-1.5 rounded-full bg-[#3b6fd8]" /> : null}
      {label}
    </span>
  );
}
