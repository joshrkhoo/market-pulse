"use client";

import { memo, useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import type { MarketHistoryResponse, Period, PricePoint } from "@/types/market";
import { downsample } from "@/lib/chart";
import { formatAxisDate, formatLevel, formatReturn, formatTooltipDate } from "@/lib/format";

import { Skeleton } from "./ui";

interface MarketChartProps {
  history: MarketHistoryResponse | null;
  loading: boolean;
}

const UP = "#22c55e";
const DOWN = "#f43f5e";

function Message({ children, tone = "muted" }: { children: React.ReactNode; tone?: "muted" | "warn" }) {
  return (
    <div
      className={`flex h-full items-center justify-center px-6 text-center text-sm ${
        tone === "warn" ? "text-amber-300" : "text-ink-faint"
      }`}
    >
      {children}
    </div>
  );
}

interface PriceAreaProps {
  data: PricePoint[];
  period: Period;
  first: number;
  up: boolean;
  onHover: (index: number | null) => void;
}

/**
 * The chart itself, memoised so moving the pointer (which only updates the readout)
 * never re-renders the SVG. Recharts' own animation is off: it re-tweens every point,
 * which stutters on long ranges. The wrapper's clip reveal animates instead.
 */
const PriceArea = memo(function PriceArea({ data, period, first, up, onHover }: PriceAreaProps) {
  const color = up ? UP : DOWN;
  const gradient = up ? "mp-area-up" : "mp-area-down";
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart
        data={data}
        margin={{ top: 12, right: 4, left: 0, bottom: 0 }}
        onMouseMove={(state) => {
          const index = Number(state?.activeTooltipIndex);
          onHover(Number.isFinite(index) ? index : null);
        }}
        onMouseLeave={() => onHover(null)}
      >
        <defs>
          <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.28} />
            <stop offset="70%" stopColor={color} stopOpacity={0.04} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="#1f1f24" vertical={false} />
        <XAxis
          dataKey="timestamp"
          tickFormatter={(value) => formatAxisDate(String(value), period)}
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
          tickFormatter={(value: number) => formatLevel(value)}
          stroke="#63636e"
          fontSize={11}
          tickLine={false}
          axisLine={false}
          width={72}
        />
        <ReferenceLine y={first} stroke="#63636e" strokeDasharray="3 4" strokeOpacity={0.7} />
        <Tooltip
          cursor={{ stroke: color, strokeOpacity: 0.6, strokeDasharray: "3 3" }}
          // The readout above carries the numbers; the tooltip is just the crosshair
          content={() => null}
          isAnimationActive={false}
        />
        <Area
          type="monotone"
          dataKey="close"
          stroke={color}
          strokeWidth={1.75}
          fill={`url(#${gradient})`}
          isAnimationActive={false}
          activeDot={{ r: 4, fill: color, stroke: "#08080a", strokeWidth: 2 }}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
});

/**
 * Single-market price history as an area chart.
 * The color follows the range's return (green up, red down), a dashed line marks
 * where the range started, and hovering shows the price and change since then.
 */
export function MarketChart({ history, loading }: MarketChartProps) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const data = useMemo(() => downsample(history?.points ?? [], (point) => point.close), [history]);

  // Only the first load shows a skeleton; later loads keep the old chart so nothing jumps
  if (loading && !history) {
    return (
      <div className="flex h-full flex-col justify-end gap-3 p-2">
        <Skeleton className="h-full w-full rounded-xl opacity-60" />
      </div>
    );
  }
  if (!history) return <Message>Select a market to view its history.</Message>;
  if (history.error) return <Message tone="warn">{history.error}</Message>;
  if (data.length === 0) return <Message>No historical data for this range.</Message>;

  const first = data[0].close;
  const up = data[data.length - 1].close >= first;
  const hovered = hoverIndex !== null && data[hoverIndex] ? data[hoverIndex] : null;
  const shown = hovered ?? data[data.length - 1];
  const sinceStart = ((shown.close - first) / first) * 100;

  return (
    <div className="flex h-full flex-col">
      {/* Readout: latest point, or the hovered one while the pointer is on the chart */}
      <div className="flex h-6 items-center gap-2 px-1 text-xs text-ink-faint">
        <span>{formatTooltipDate(shown.timestamp, history.period)}</span>
        <span className="text-ink tabular-nums">{formatLevel(shown.close)}</span>
        <span className={`tabular-nums ${sinceStart >= 0 ? "text-up" : "text-down"}`}>{formatReturn(sinceStart)}</span>
        <span>{hovered ? "since range start" : `over ${history.period}`}</span>
        {loading && <span className="ml-auto animate-pulse text-ink-faint">Updating…</span>}
      </div>

      <div className={`min-h-0 flex-1 transition-opacity duration-300 ${loading ? "opacity-40" : ""}`} aria-busy={loading}>
        {/* A new market or range remounts this and replays the reveal; quiet refreshes don't */}
        <div key={`${history.symbol}-${history.period}`} className="h-full animate-reveal">
          <PriceArea data={data} period={history.period} first={first} up={up} onHover={setHoverIndex} />
        </div>
      </div>
    </div>
  );
}
