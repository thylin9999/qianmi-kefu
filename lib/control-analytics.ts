export type AnalyticsRange = "1d" | "7d" | "15d" | "30d" | "90d" | "180d";

export type AnalyticsBucketUnit = "hour" | "day" | "week";

export type AnalyticsSeriesPoint = {
  t: string;
  count: number;
};

export type AnalyticsAgentSlice = {
  agent_id: string;
  account: string;
  display_name: string;
  count: number;
};

export type ReceptionAnalytics = {
  range: AnalyticsRange;
  bucket_unit: AnalyticsBucketUnit;
  from: string;
  to: string;
  total: number;
  team_total: number;
  agent_id: string | null;
  series: AnalyticsSeriesPoint[];
  agents: AnalyticsAgentSlice[];
};

export const ANALYTICS_RANGES: { id: AnalyticsRange; label: string; hint: string }[] = [
  { id: "1d", label: "近 1 天", hint: "按小时" },
  { id: "7d", label: "近 7 天", hint: "按天" },
  { id: "15d", label: "近 15 天", hint: "按天" },
  { id: "30d", label: "近 30 天", hint: "按天" },
  { id: "90d", label: "近 3 个月", hint: "按周" },
  { id: "180d", label: "近半年", hint: "按周" },
];

export function parseReceptionAnalytics(value: unknown): ReceptionAnalytics | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const raw = value as Record<string, unknown>;
  const range = raw.range;
  if (range !== "1d" && range !== "7d" && range !== "15d" && range !== "30d" && range !== "90d" && range !== "180d") {
    return null;
  }

  const bucket = raw.bucket_unit;
  if (bucket !== "hour" && bucket !== "day" && bucket !== "week") {
    return null;
  }

  const series = Array.isArray(raw.series)
    ? raw.series.map((item) => {
        const row = item as Record<string, unknown>;
        return {
          t: String(row.t ?? ""),
          count: Number(row.count ?? 0) || 0,
        };
      })
    : [];

  const agents = Array.isArray(raw.agents)
    ? raw.agents.map((item) => {
        const row = item as Record<string, unknown>;
        return {
          agent_id: String(row.agent_id ?? ""),
          account: String(row.account ?? ""),
          display_name: String(row.display_name ?? ""),
          count: Number(row.count ?? 0) || 0,
        };
      })
    : [];

  return {
    range,
    bucket_unit: bucket,
    from: String(raw.from ?? ""),
    to: String(raw.to ?? ""),
    total: Number(raw.total ?? 0) || 0,
    team_total: Number(raw.team_total ?? 0) || 0,
    agent_id: raw.agent_id ? String(raw.agent_id) : null,
    series,
    agents,
  };
}

export function formatBucketLabel(iso: string, unit: AnalyticsBucketUnit, locale = "zh-CN"): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  if (unit === "hour") {
    return new Intl.DateTimeFormat(locale, { month: "numeric", day: "numeric", hour: "2-digit" }).format(date);
  }

  if (unit === "week") {
    return new Intl.DateTimeFormat(locale, { month: "numeric", day: "numeric" }).format(date);
  }

  return new Intl.DateTimeFormat(locale, { month: "numeric", day: "numeric" }).format(date);
}