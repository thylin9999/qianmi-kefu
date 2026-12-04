"use client";

import { formatBucketLabel, type AnalyticsBucketUnit, type AnalyticsSeriesPoint } from "@/lib/control-analytics";

const pieColors = ["#3b6fd8", "#8b7cf6", "#22c55e", "#f59e0b", "#ef4444", "#06b6d4", "#64748b", "#ec4899"];

export function LineTrendChart({
  series,
  unit,
  height = 220,
}: {
  series: AnalyticsSeriesPoint[];
  unit: AnalyticsBucketUnit;
  height?: number;
}) {
  const width = 640;
  const pad = { top: 16, right: 12, bottom: 28, left: 36 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const max = Math.max(1, ...series.map((point) => point.count));
  const points = series.map((point, index) => {
    const x = pad.left + (series.length <= 1 ? innerW / 2 : (index / (series.length - 1)) * innerW);
    const y = pad.top + innerH - (point.count / max) * innerH;
    return { x, y, point };
  });
  const polyline = points.map((item) => `${item.x},${item.y}`).join(" ");
  const labels = pickLabels(series, 6);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full max-h-[280px]" role="img" aria-label="接待趋势折线图">
      {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
        const y = pad.top + innerH * (1 - ratio);
        return (
          <g key={ratio}>
            <line x1={pad.left} x2={width - pad.right} y1={y} y2={y} stroke="#e2e8f0" strokeWidth="1" />
            <text x={pad.left - 6} y={y + 4} textAnchor="end" className="fill-slate-400 text-[10px]">
              {Math.round(max * ratio)}
            </text>
          </g>
        );
      })}
      {points.length > 0 ? <polyline fill="none" stroke="#3b6fd8" strokeWidth="2.5" strokeLinejoin="round" points={polyline} /> : null}
      {points.map((item, index) => (
        <circle key={index} cx={item.x} cy={item.y} r="3.5" fill="#3b6fd8" />
      ))}
      {labels.map(({ index, point }) => {
        const x = pad.left + (series.length <= 1 ? innerW / 2 : (index / (series.length - 1)) * innerW);
        return (
          <text key={index} x={x} y={height - 8} textAnchor="middle" className="fill-slate-500 text-[10px]">
            {formatBucketLabel(point.t, unit)}
          </text>
        );
      })}
    </svg>
  );
}

export function BarCompareChart({
  items,
  height = 220,
}: {
  items: { label: string; sub?: string; value: number }[];
  height?: number;
}) {
  const max = Math.max(1, ...items.map((item) => item.value));
  const width = 640;
  const pad = { top: 12, right: 12, bottom: 52, left: 12 };
  const chartH = height - pad.top - pad.bottom;
  const gap = 10;
  const barW = items.length > 0 ? (width - pad.left - pad.right - gap * (items.length - 1)) / items.length : 0;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full max-h-[280px]" role="img" aria-label="接待对比柱状图">
      {items.map((item, index) => {
        const h = (item.value / max) * chartH;
        const x = pad.left + index * (barW + gap);
        const y = pad.top + chartH - h;
        return (
          <g key={item.label + index}>
            <rect x={x} y={y} width={barW} height={Math.max(h, item.value > 0 ? 4 : 0)} rx="6" fill="#3b6fd8" opacity={0.88 - index * 0.03} />
            <text x={x + barW / 2} y={pad.top + chartH + 14} textAnchor="middle" className="fill-slate-700 text-[10px] font-medium">
              {truncate(item.label, 6)}
            </text>
            {item.sub ? (
              <text x={x + barW / 2} y={pad.top + chartH + 26} textAnchor="middle" className="fill-slate-400 text-[9px]">
                {item.sub}
              </text>
            ) : null}
            <text x={x + barW / 2} y={y - 4} textAnchor="middle" className="fill-slate-600 text-[10px] tabular-nums">
              {item.value}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function PieShareChart({
  slices,
  centerLabel,
}: {
  slices: { label: string; value: number }[];
  centerLabel?: string;
}) {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  const size = 220;
  const radius = 82;
  const cx = size / 2;
  const cy = size / 2;
  let angle = -Math.PI / 2;

  if (total <= 0) {
    return (
      <div className="flex h-[220px] items-center justify-center text-sm text-slate-400">
        暂无数据
      </div>
    );
  }

  const arcs = slices.map((slice, index) => {
    const portion = slice.value / total;
    const sweep = portion * Math.PI * 2;
    const start = angle;
    const end = angle + sweep;
    angle = end;
    const large = sweep > Math.PI ? 1 : 0;
    const x1 = cx + radius * Math.cos(start);
    const y1 = cy + radius * Math.sin(start);
    const x2 = cx + radius * Math.cos(end);
    const y2 = cy + radius * Math.sin(end);
    const path = `M ${cx} ${cy} L ${x1} ${y1} A ${radius} ${radius} 0 ${large} 1 ${x2} ${y2} Z`;
    return { path, color: pieColors[index % pieColors.length], slice };
  });

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="接待占比扇形图">
        {arcs.map((arc, index) => (
          <path key={index} d={arc.path} fill={arc.color} stroke="#fff" strokeWidth="1.5" />
        ))}
        {centerLabel ? (
          <text x={cx} y={cy} textAnchor="middle" dominantBaseline="middle" className="fill-slate-700 text-[13px] font-semibold">
            {centerLabel}
          </text>
        ) : null}
      </svg>
      <ul className="min-w-0 flex-1 space-y-2 text-sm">
        {slices.map((slice, index) => (
          <li key={slice.label} className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: pieColors[index % pieColors.length] }} />
            <span className="min-w-0 truncate text-slate-700">{slice.label}</span>
            <span className="ml-auto tabular-nums text-slate-500">
              {slice.value} ({Math.round((slice.value / total) * 100)}%)
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function seriesBarItems(series: AnalyticsSeriesPoint[], unit: AnalyticsBucketUnit) {
  return series.map((point) => ({
    label: formatBucketLabel(point.t, unit),
    value: point.count,
  }));
}

export function pickTopSlices<T extends { label: string; value: number }>(items: T[], max = 6): T[] {
  const sorted = [...items].sort((left, right) => right.value - left.value);
  const head = sorted.slice(0, max);
  const rest = sorted.slice(max);
  const restValue = rest.reduce((sum, item) => sum + item.value, 0);

  if (restValue > 0) {
    return [...head, { label: "其他", value: restValue } as T];
  }

  return head;
}

function pickLabels(series: AnalyticsSeriesPoint[], max: number) {
  if (series.length <= max) {
    return series.map((point, index) => ({ index, point }));
  }

  const step = Math.ceil(series.length / max);
  const picked: { index: number; point: AnalyticsSeriesPoint }[] = [];

  for (let index = 0; index < series.length; index += step) {
    picked.push({ index, point: series[index] });
  }

  return picked;
}

function truncate(value: string, max: number) {
  return value.length > max ? `${value.slice(0, max)}…` : value;
}