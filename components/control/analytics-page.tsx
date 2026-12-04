"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  BarCompareChart,
  LineTrendChart,
  PieShareChart,
  pickTopSlices,
  seriesBarItems,
} from "@/components/control/analytics-charts";
import { ControlPage, ControlPanel, controlButtonSecondary } from "@/components/control/page-frame";
import { useControl } from "@/components/control/shell";
import {
  ANALYTICS_RANGES,
  parseReceptionAnalytics,
  type AnalyticsRange,
  type ReceptionAnalytics,
} from "@/lib/control-analytics";
import { actionError } from "@/lib/chat";
import { getControlClient } from "@/lib/supabase/control";

export function AnalyticsPage() {
  const { agents, ready } = useControl();
  const [range, setRange] = useState<AnalyticsRange>("7d");
  const [agentId, setAgentId] = useState("");
  const [data, setData] = useState<ReceptionAnalytics | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const supabase = getControlClient();
    if (!supabase) {
      setError("还没有配置 Supabase。");
      return;
    }

    setLoading(true);
    setError(null);
    const { data: raw, error: rpcError } = await supabase.rpc("control_reception_analytics", {
      p_agent_id: agentId || null,
      p_range: range,
    });
    setLoading(false);

    if (rpcError) {
      setError(actionError(rpcError.message));
      setData(null);
      return;
    }

    setData(parseReceptionAnalytics(raw));
  }, [agentId, range]);

  useEffect(() => {
    if (!ready) {
      return;
    }

    void load();
  }, [load, ready]);

  const rangeMeta = ANALYTICS_RANGES.find((item) => item.id === range);
  const isAllAgents = !agentId;

  const barItems = useMemo(() => {
    if (!data) {
      return [];
    }

    if (isAllAgents) {
      return data.agents.map((agent) => ({
        label: agent.display_name || agent.account,
        sub: agent.account,
        value: agent.count,
      }));
    }

    return seriesBarItems(data.series, data.bucket_unit).map((item) => ({
      label: item.label,
      value: item.value,
    }));
  }, [data, isAllAgents]);

  const pieSlices = useMemo(() => {
    if (!data) {
      return [];
    }

    if (isAllAgents) {
      return pickTopSlices(
        data.agents.map((agent) => ({
          label: agent.display_name || agent.account,
          value: agent.count,
        })),
      );
    }

    return pickTopSlices(
      data.series
        .filter((point) => point.count > 0)
        .map((point) => ({
          label: formatShort(point.t, data.bucket_unit),
          value: point.count,
        })),
    );
  }, [data, isAllAgents]);

  const shareHint = data && !isAllAgents && data.team_total > 0
    ? `占全站 ${Math.round((data.total / data.team_total) * 100)}%`
    : undefined;

  return (
    <ControlPage
      lead="按接待次数统计（每次接入或转接入记 1 次）。选择时间范围与客服后，三个图联动刷新。"
      action={
        <button type="button" onClick={() => void load()} disabled={loading} className={controlButtonSecondary}>
          {loading ? "加载中…" : "刷新图表"}
        </button>
      }
    >
      <ControlPanel className="mb-4 p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end">
          <label className="block min-w-[12rem] flex-1">
            <span className="text-sm font-medium text-slate-700">统计对象</span>
            <select
              value={agentId}
              onChange={(event) => setAgentId(event.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-[15px] text-slate-900 outline-none focus:border-slate-400"
            >
              <option value="">全部客服（汇总）</option>
              {agents.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.display_name}（{agent.account}）
                </option>
              ))}
            </select>
          </label>
          <div className="flex-1">
            <span className="text-sm font-medium text-slate-700">时间范围</span>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {ANALYTICS_RANGES.map((item) => {
                const active = item.id === range;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setRange(item.id)}
                    className={`rounded-full px-3 py-1.5 text-sm ${
                      active ? "bg-[#3b6fd8] text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-slate-500">
              当前粒度：{rangeMeta?.hint ?? "按天"}
              {data ? ` · 共 ${data.total} 次接待` : null}
              {shareHint ? ` · ${shareHint}` : null}
            </p>
          </div>
        </div>
      </ControlPanel>

      {error ? <p className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p> : null}

      {!error && data && data.total === 0 ? (
        <ControlPanel className="p-8 text-center text-[15px] text-slate-500">该时段还没有接待记录。</ControlPanel>
      ) : null}

      {data && data.total > 0 ? (
        <div className="grid gap-4 xl:grid-cols-2">
          <ChartCard title="趋势曲线" hint="接待次数随时间变化">
            <LineTrendChart series={data.series} unit={data.bucket_unit} />
          </ChartCard>
          <ChartCard title={isAllAgents ? "客服对比" : "分桶对比"} hint={isAllAgents ? "区间内各客服接待次数" : "该客服在各时间桶的接待次数"}>
            <BarCompareChart items={barItems.slice(0, 12)} />
          </ChartCard>
          <ChartCard title={isAllAgents ? "客服占比" : "时段占比"} hint={isAllAgents ? "全站接待中的构成" : "该客服接待在各时间桶的构成"} className="xl:col-span-2">
            <PieShareChart slices={pieSlices} centerLabel={isAllAgents ? `${data.total}` : `${data.total}`} />
          </ChartCard>
        </div>
      ) : null}
    </ControlPage>
  );
}

function ChartCard({
  title,
  hint,
  className = "",
  children,
}: {
  title: string;
  hint: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_8px_24px_rgba(59,111,216,0.06)] ${className}`}>
      <h2 className="text-base font-semibold text-slate-900">{title}</h2>
      <p className="mt-1 text-sm text-slate-500">{hint}</p>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function formatShort(iso: string, unit: ReceptionAnalytics["bucket_unit"]) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  if (unit === "hour") {
    return new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit" }).format(date);
  }

  return new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric" }).format(date);
}