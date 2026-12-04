"use client";

import { useCallback, useEffect, useState } from "react";
import { ControlPage, ControlPanel, controlButtonSecondary } from "@/components/control/page-frame";
import { actionError } from "@/lib/chat";
import { getControlClient } from "@/lib/supabase/control";
import { useToast } from "@/components/toast-provider";

type VisitorRow = {
  ip: string | null;
  visitor_name: string | null;
  region: string | null;
  device: string | null;
  browser: string | null;
  visit_count: number;
  message_count: number;
  waiting_count: number;
  active_count: number;
  last_seen: string | null;
  agent_name: string | null;
  banned: boolean;
};

export function VisitorsPage() {
  const toast = useToast();
  const [rows, setRows] = useState<VisitorRow[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyIp, setBusyIp] = useState<string | null>(null);
  const [pending, setPending] = useState<VisitorRow | null>(null);

  const load = useCallback(async () => {
    const supabase = getControlClient();

    if (!supabase) {
      setError("还没有配置 Supabase，来访列表打不开。");
      setReady(true);
      return;
    }

    const { data, error: listError } = await supabase.rpc("control_visitors");

    if (listError) {
      setError(actionError(listError.message));
      setReady(true);
      return;
    }

    setRows((data ?? []) as VisitorRow[]);
    setError(null);
    setReady(true);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function changeBan(row: VisitorRow, ban: boolean) {
    const supabase = getControlClient();
    const ip = row.ip?.trim() ?? "";

    if (!supabase || !ip || busyIp) {
      return;
    }

    setBusyIp(ip);
    setError(null);
    const { error: banError } = await supabase.rpc(ban ? "ban_visitor_ip" : "unban_visitor_ip", { p_ip: ip });
    setBusyIp(null);
    setPending(null);

    if (banError) {
      setError(actionError(banError.message));
      return;
    }

    await load();
    toast.success(ban ? "已封禁该 IP" : "已解除封禁");
  }

  return (
    <ControlPage
      lead="按 IP 汇总来访记录。封禁后该 IP 不能新进线；已有会话保留。"
      action={
        <button type="button" onClick={() => void load()} className={controlButtonSecondary}>
          刷新
        </button>
      }
    >
      {error ? <p className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-800">{error}</p> : null}
      {ready ? (
        <div className="mb-4 grid grid-cols-2 gap-3">
          <VisitorSummaryCard label="来访 IP" value={rows.length} hint="已记录的不同 IP" tone="blue" />
          <VisitorSummaryCard label="已封禁" value={rows.filter((row) => row.banned).length} hint="当前禁止进线" tone="rose" />
        </div>
      ) : null}
      <ControlPanel>
        {!ready ? <p className="px-5 py-8 text-sm text-slate-500">正在加载…</p> : null}
        {ready && rows.length === 0 ? <p className="px-5 py-12 text-center text-sm text-slate-500">还没有人进线。</p> : null}
        {rows.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-[15px]">
              <thead className="bg-slate-50 text-sm text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">访客</th>
                  <th className="px-3 py-3 font-medium">IP</th>
                  <th className="px-3 py-3 font-medium">地区</th>
                  <th className="px-3 py-3 font-medium">设备</th>
                  <th className="px-3 py-3 text-right font-medium">进线</th>
                  <th className="px-3 py-3 text-right font-medium">消息</th>
                  <th className="px-3 py-3 font-medium">最近进线</th>
                  <th className="px-3 py-3 font-medium">状态</th>
                  <th className="px-3 py-3 font-medium">客服</th>
                  <th className="px-5 py-3 text-right font-medium">操作</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const ip = row.ip?.trim() ?? "";
                  const device = [row.device, row.browser].filter(Boolean).join(" · ");

                  return (
                    <tr key={ip || row.visitor_name || row.last_seen || "visitor"} className="border-t border-slate-100">
                      <td className="px-5 py-3.5 font-medium text-slate-950">{row.visitor_name || "—"}</td>
                      <td className="px-3 py-3.5 text-slate-700">{ip || "没有 IP"}</td>
                      <td className="px-3 py-3.5 text-slate-500">{row.region || "—"}</td>
                      <td className="px-3 py-3.5 text-slate-500">{device || "—"}</td>
                      <td className="px-3 py-3.5 text-right tabular-nums">{row.visit_count}</td>
                      <td className="px-3 py-3.5 text-right tabular-nums">{row.message_count}</td>
                      <td className="px-3 py-3.5 text-slate-500">{formatWhen(row.last_seen)}</td>
                      <td className="px-3 py-3.5">
                        <VisitorStatus row={row} />
                      </td>
                      <td className="px-3 py-3.5 text-slate-500">{row.agent_name || "—"}</td>
                      <td className="px-5 py-3.5 text-right">
                        {ip ? (
                          <button
                            type="button"
                            disabled={busyIp === ip}
                            onClick={() => setPending(row)}
                            className={`inline-flex h-9 items-center rounded-lg border px-3 text-sm disabled:opacity-60 ${
                              row.banned
                                ? "border-slate-200 bg-white text-slate-700"
                                : "border-red-200 bg-red-50 text-red-700"
                            }`}
                          >
                            {row.banned ? "解除" : "封禁"}
                          </button>
                        ) : (
                          <span className="text-sm text-slate-400">不能封禁</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </ControlPanel>
      {pending?.ip ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/40 px-4" onMouseDown={() => setPending(null)}>
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl" onMouseDown={(event) => event.stopPropagation()}>
            <h2 className="text-lg font-semibold text-slate-950">{pending.banned ? "解除封禁" : "封禁 IP"}</h2>
            <p className="mt-3 text-[15px] leading-7 text-slate-600">
              {pending.banned
                ? `解除后，${pending.ip} 可以再次进线。`
                : `封禁后，${pending.ip} 不能再进线，也不能继续发消息。已经存在的会话会留着，不会删除。`}
              {sharedLocalIp(pending.ip) ? " 这个地址是本机访客共用的，封禁后本机上的访客都会进不来。" : ""}
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={() => setPending(null)} className="rounded-lg px-4 py-2 text-sm text-slate-600">
                取消
              </button>
              <button
                type="button"
                disabled={busyIp === pending.ip}
                onClick={() => void changeBan(pending, !pending.banned)}
                className="rounded-lg bg-slate-950 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
              >
                {pending.banned ? "解除" : "封禁"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </ControlPage>
  );
}

function VisitorSummaryCard({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: number;
  hint: string;
  tone: "blue" | "rose";
}) {
  const accent = tone === "rose" ? "text-red-700" : "text-[#2a5cb8]";
  const bg = tone === "rose" ? "bg-red-50/80" : "bg-[#eef5ff]";

  return (
    <article className={`rounded-2xl border border-slate-200/90 px-4 py-4 shadow-[0_8px_24px_rgba(59,111,216,0.05)] ${bg}`}>
      <p className="text-sm text-slate-600">{label}</p>
      <p className={`mt-1 text-3xl font-semibold tabular-nums tracking-tight ${accent}`}>{value}</p>
      <p className="mt-1 text-xs text-slate-500">{hint}</p>
    </article>
  );
}

function VisitorStatus({ row }: { row: VisitorRow }) {
  if (row.banned) {
    return <span className="inline-flex rounded-full bg-red-50 px-2.5 py-0.5 text-sm font-medium text-red-700">已封禁</span>;
  }

  if (row.active_count > 0 && row.waiting_count > 0) {
    return (
      <span className="text-sm text-slate-700">
        接待中 {row.active_count} / 待接待 {row.waiting_count}
      </span>
    );
  }

  if (row.active_count > 0) {
    return <span className="inline-flex rounded-full bg-[#e7f1ff] px-2.5 py-0.5 text-sm font-medium text-[#2a5cb8]">接待中</span>;
  }

  if (row.waiting_count > 0) {
    return <span className="inline-flex rounded-full bg-amber-50 px-2.5 py-0.5 text-sm font-medium text-amber-800">待接待</span>;
  }

  return <span className="text-slate-400">—</span>;
}

function formatWhen(value: string | null) {
  if (!value) {
    return "—";
  }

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

function sharedLocalIp(ip: string) {
  return ip === "本地访问" || ip === "本地网络";
}
