"use client";

import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import type { ComparisonResponse, Period } from "@/types/market";
import { stride } from "@/lib/chart";
import { formatAxisDate, formatReturn, formatTooltipDate } from "@/lib/format";

import { Skeleton } from "./ui";

interface ComparisonChartProps {
  comparison: ComparisonResponse | null;
  loading: boolean;
  colors: Record<string, string>;
}

interface TooltipRow {
  dataKey?: string | number;
  name?: string | number;
  value?: number | string;
  color?: string;
}

/**
 * Tooltip listing every line at the hovered date, best performer first
 */
function CompareTooltip({
  active,
  payload,
  label,
  period,
}: {
  active?: boolean;
  payload?: readonly TooltipRow[];
  label?: string | number;
  period: Period;
}) {
  if (!active || !payload?.length) return null;
  const rows = [...payload].sort((a, b) => Number(b.value) - Number(a.value));
  return (
    <div className="min-w-48 rounded-xl border border-line-strong bg-canvas/95 px-3 py-2.5 shadow-2xl backdrop-blur">
      <div className="mb-1.5 text-[11px] text-ink-faint">{formatTooltipDate(String(label), period)}</div>
      {rows.map((row) => {
        const change = Number(row.value) - 100;
        return (
          <div key={String(row.dataKey)} className="flex items-center justify-between gap-4 py-0.5 text-xs">
            <span className="flex items-center gap-2 text-ink-soft">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: row.color }} />
              {row.name}
            </span>
            <span className={`tabular-nums ${change >= 0 ? "text-up" : "text-down"}`}>
              {formatReturn(change)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Every compared market rebased to 100 at the start of the range, plus a card per market
 * with its return in local currency and, in a base-currency view, after FX
 */
export function ComparisonChart({ comparison, loading, colors }: ComparisonChartProps) {
  if (loading && !comparison) {
    return (
      <div className="flex flex-col gap-3">
        <Skeleton className="h-[320px] w-full rounded-xl opacity-60" />
      </div>
    );
  }
  if (!comparison) return null;
  if (comparison.error) {
    return <div className="flex h-[320px] items-center justify-center text-sm text-amber-300">{comparison.error}</div>;
  }

  const isLocal = comparison.perspective === "local";
  const active = comparison.series.filter((series) => series.points.length > 0);
  if (active.length === 0) {
    return (
      <div className="flex h-[320px] items-center justify-center text-sm text-ink-faint">
        No comparable history for this range and currency.
      </div>
    );
  }

  // Merge timestamps across series into one row per time for Recharts
  const byTime = new Map<string, Record<string, number | string>>();
  for (const series of active) {
    for (const point of series.points) {
      const row = byTime.get(point.timestamp) ?? { timestamp: point.timestamp };
      row[series.symbol] = point.rebased;
      byTime.set(point.timestamp, row);
    }
  }
  const data = stride(Array.from(byTime.values()).sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp))));
  // Replay the reveal only when what's being compared changes, not on a quiet refetch
  const revealKey = `${comparison.period}-${comparison.perspective}-${comparison.base_currency}-${active.map((series) => series.symbol).join(",")}`;

  return (
    <div className={`flex flex-col gap-4 transition-opacity duration-300 ${loading ? "opacity-40" : ""}`} aria-busy={loading}>
      <div key={revealKey} className="h-[320px] animate-reveal">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="#1f1f24" vertical={false} />
            <XAxis
              dataKey="timestamp"
              tickFormatter={(value) => formatAxisDate(String(value), comparison.period)}
              stroke="#63636e"
              fontSize={11}
              tickLine={false}
              axisLine={false}
              minTickGap={40}
              tickMargin={8}
            />
            <YAxis
              orientation="right"
              domain={["auto", "auto"]}
              stroke="#63636e"
              fontSize={11}
              tickLine={false}
              axisLine={false}
              width={44}
              // Short ranges move a fraction of a point, so keep a decimal when ticks need one
              tickFormatter={(value: number) => (Number.isInteger(value) ? value.toFixed(0) : value.toFixed(1))}
            />
            <ReferenceLine y={100} stroke="#63636e" strokeDasharray="3 4" strokeOpacity={0.7} />
            <Tooltip
              isAnimationActive={false}
              cursor={{ stroke: "#63636e", strokeDasharray: "3 3" }}
              content={(props) => (
                <CompareTooltip
                  active={props.active}
                  payload={props.payload as readonly TooltipRow[] | undefined}
                  label={props.label as string | number | undefined}
                  period={comparison.period}
                />
              )}
            />
            {active.map((series) => (
              <Line
                key={series.symbol}
                type="monotone"
                dataKey={series.symbol}
                name={series.name}
                stroke={colors[series.symbol]}
                strokeWidth={1.75}
                dot={false}
                activeDot={{ r: 3.5, stroke: "#08080a", strokeWidth: 2 }}
                connectNulls
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* Return cards, best first */}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
        {[...comparison.series]
          .sort((a, b) => {
            const x = (isLocal ? a.local_return_pct : a.base_return_pct) ?? -Infinity;
            const y = (isLocal ? b.local_return_pct : b.base_return_pct) ?? -Infinity;
            return y - x;
          })
          .map((series, index) => {
            const headline = isLocal ? series.local_return_pct : series.base_return_pct;
            return (
              <div
                key={series.symbol}
                className="animate-fade-up rounded-xl border border-line bg-canvas p-3"
                style={{ animationDelay: `${index * 40}ms` }}
              >
                <div className="flex items-center gap-2 text-xs text-ink-soft">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: colors[series.symbol] }} />
                  <span className="truncate">{series.name}</span>
                </div>
                <div
                  className={`mt-1.5 text-lg tabular-nums ${
                    headline === null ? "text-ink-faint" : headline >= 0 ? "text-up" : "text-down"
                  }`}
                >
                  {formatReturn(headline)}
                </div>
                <div className="text-[11px] text-ink-faint">
                  {isLocal || series.native_currency === comparison.base_currency
                    ? `in ${series.native_currency}`
                    : `in ${comparison.base_currency} · ${formatReturn(series.local_return_pct)} in ${series.native_currency}`}
                </div>
                {series.error && <div className="mt-1 text-[11px] text-amber-300">{series.error}</div>}
              </div>
            );
          })}
      </div>
    </div>
  );
}
