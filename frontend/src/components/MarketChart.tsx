"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type { MarketHistoryResponse } from "@/types/market";
import { formatAxisDate, formatLevel, formatTooltipDate, quoteNoun } from "@/lib/format";

/* 
A component to display the chart of a market
*/
interface MarketChartProps {
  history: MarketHistoryResponse | null;
  loading: boolean;
}

/* 
A component to display the chart of a market
*/
export function MarketChart({ history, loading }: MarketChartProps) {
  // Only show the placeholder on first load; later loads keep the old chart in place
  if (loading && !history) {
    return (
      <div className="flex h-80 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900/40 text-sm text-zinc-400">
        Loading chart…
      </div>
    );
  }

  if (!history) {
    return (
      <div className="flex h-80 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900/40 text-sm text-zinc-400">
        Select a market to view its history.
      </div>
    );
  }

  if (history.error) {
    return (
      <div className="flex h-80 items-center justify-center rounded-xl border border-amber-900/50 bg-amber-950/20 px-6 text-center text-sm text-amber-300">
        {history.error}
      </div>
    );
  }

  if (history.points.length === 0) {
    return (
      <div className="flex h-80 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900/40 text-sm text-zinc-400">
        No historical data available for this period.
      </div>
    );
  }

  const data = history.points.map((point) => ({
    timestamp: point.timestamp,
    close: point.close,
  }));

  return (
    <div
      aria-busy={loading}
      className={`relative h-80 rounded-xl border border-zinc-800 bg-zinc-900/40 p-4 transition-opacity ${
        loading ? "opacity-50" : ""
      }`}
    >
    {loading && (
        <span className="pointer-events-none absolute right-3 top-3 rounded-md bg-zinc-800/90 px-2 py-1 text-xs text-zinc-300">
          Updating…
        </span>
      )}
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="#27272a" strokeDasharray="3 3" />
          <XAxis
            dataKey="timestamp"
            tickFormatter={(value) => formatAxisDate(value, history.period)}
            stroke="#71717a"
            fontSize={12}
            minTickGap={24}
          />
          <YAxis
            domain={["auto", "auto"]}
            tickFormatter={(value: number) => formatLevel(value)}
            stroke="#71717a"
            fontSize={12}
            width={72}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#18181b",
              border: "1px solid #3f3f46",
              borderRadius: "8px",
            }}
            labelFormatter={(value) => formatTooltipDate(String(value), history.period)}
            formatter={(value) => [formatLevel(Number(value)), quoteNoun(history.kind)]}
          />
          <Line
            type="monotone"
            dataKey="close"
            stroke="#38bdf8"
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
