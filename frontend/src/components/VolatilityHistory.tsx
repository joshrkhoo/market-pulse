"use client";

import { memo, useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import type { MarketBacktest, MarketSnapshot, VolatilityForecast } from "@/types/market";
import { stride } from "@/lib/chart";

import { Panel, PanelTitle, Segmented, Skeleton } from "./ui";

const ACTUAL = "#8b8b96";
const BENCH = "#38bdf8";
const LIVE = "#22c55e";

type Range = "1Y" | "5Y" | "All";
const RANGES: { value: Range; label: string }[] = [
  { value: "1Y", label: "1Y" },
  { value: "5Y", label: "5Y" },
  { value: "All", label: "All" },
];
const RANGE_YEARS: Record<Range, number | null> = { "1Y": 1, "5Y": 5, All: null };

interface Row {
  date: string;
  actual?: number;
  bench?: number;
  live?: number;
  // Dashed hop from the last tested forecast to next week's live forecast
  next?: number;
}

const axis = { stroke: "#63636e", fontSize: 11, tickLine: false, axisLine: false } as const;

// Dates are calendar days, so format them in UTC to avoid shifting a day in western time zones
function formatDay(value: string, withYear = true): string {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    ...(withYear ? { year: "numeric" } : {}),
  });
}

function formatAxis(value: string, range: Range): string {
  const date = new Date(`${value}T00:00:00Z`);
  if (range === "1Y") return date.toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
  return date.toLocaleDateString("en-US", { timeZone: "UTC", month: "short", year: "numeric" });
}

function daysBetween(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / 86_400_000;
}

/** Rows for one range, thinned for drawing, with next week's forecast appended */
function buildRows(backtest: MarketBacktest, range: Range, forecast?: VolatilityForecast): Row[] {
  const [, actualKey, benchKey, liveKey] = backtest.columns;
  const at = (key: string) => backtest.columns.indexOf(key);
  let rows: Row[] = backtest.rows.map((row) => ({
    date: String(row[0]),
    actual: Number(row[at(actualKey)]),
    bench: Number(row[at(benchKey)]),
    live: Number(row[at(liveKey)]),
  }));

  const years = RANGE_YEARS[range];
  if (years !== null && rows.length > 0) {
    const cutoff = new Date(`${rows[rows.length - 1].date}T00:00:00Z`);
    cutoff.setUTCFullYear(cutoff.getUTCFullYear() - years);
    const from = cutoff.toISOString().slice(0, 10);
    rows = rows.filter((row) => row.date >= from);
  }
  // The export is daily for the last year and weekly before; longer ranges go weekly throughout
  // so the last year doesn't take up more than its share of the axis
  if (range !== "1Y") {
    let lastKept = "";
    rows = rows.filter((row, index) => {
      const keep = index === rows.length - 1 || !lastKept || daysBetween(lastKept, row.date) >= 6;
      if (keep) lastKept = row.date;
      return keep;
    });
  }
  rows = stride(rows);

  const last = rows[rows.length - 1];
  if (forecast && last && forecast.as_of > last.date) {
    rows = [...rows.slice(0, -1), { ...last, next: last.live }, { date: forecast.as_of, next: forecast.forecast_vol_1w * 100 }];
  }
  return rows;
}

interface ChartProps {
  rows: Row[];
  range: Range;
  showBench: boolean;
  onHover: (index: number | null) => void;
}

/** Memoised so pointer moves only update the readout above it */
const VolChart = memo(function VolChart({ rows, range, showBench, onHover }: ChartProps) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart
        data={rows}
        margin={{ top: 8, right: 4, left: 0, bottom: 0 }}
        onMouseMove={(state) => {
          const index = Number(state?.activeTooltipIndex);
          onHover(Number.isFinite(index) ? index : null);
        }}
        onMouseLeave={() => onHover(null)}
      >
        <CartesianGrid stroke="#1f1f24" vertical={false} />
        <XAxis dataKey="date" tickFormatter={(value) => formatAxis(String(value), range)} minTickGap={48} tickMargin={8} {...axis} />
        <YAxis orientation="right" width={44} tickFormatter={(value: number) => `${value}%`} {...axis} />
        <Tooltip cursor={{ stroke: "#63636e", strokeDasharray: "3 3" }} content={() => null} isAnimationActive={false} />
        <Line dataKey="actual" stroke={ACTUAL} strokeWidth={1.1} dot={false} isAnimationActive={false} />
        {showBench && (
          <Line dataKey="bench" stroke={BENCH} strokeWidth={1.2} strokeDasharray="4 3" dot={false} isAnimationActive={false} />
        )}
        <Line
          dataKey="live"
          stroke={LIVE}
          strokeWidth={1.75}
          dot={false}
          activeDot={{ r: 3.5, fill: LIVE, stroke: "#08080a", strokeWidth: 2 }}
          isAnimationActive={false}
        />
        <Line
          dataKey="next"
          stroke={LIVE}
          strokeWidth={1.5}
          strokeDasharray="2 3"
          connectNulls
          dot={(props: { cx?: number; cy?: number; index?: number }) =>
            props.index === rows.length - 1 && props.cx !== undefined && props.cy !== undefined ? (
              <circle key="next" cx={props.cx} cy={props.cy} r={4.5} fill={LIVE} stroke="#08080a" strokeWidth={2} />
            ) : (
              <g key={`n${props.index}`} />
            )
          }
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
});

function Key({ color, label, dashed = false }: { color: string; label: string; dashed?: boolean }) {
  return (
    <span className="flex items-center gap-1.5">
      <span
        className="h-0.5 w-4 rounded-full"
        style={{ background: dashed ? `repeating-linear-gradient(90deg, ${color} 0 3px, transparent 3px 5px)` : color }}
      />
      {label}
    </span>
  );
}

interface VolatilityHistoryProps {
  symbol: string;
  market?: MarketSnapshot;
  backtest: MarketBacktest | null;
  loading: boolean;
  forecast?: VolatilityForecast;
}

/**
 * The selected market's volatility over time: what actually happened, what the model forecast
 * a week earlier (out of sample), and next week's live forecast at the end of the line
 */
export function VolatilityHistory({ symbol, market, backtest, loading, forecast }: VolatilityHistoryProps) {
  const [range, setRange] = useState<Range>("1Y");
  const [showBench, setShowBench] = useState(false);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const rows = useMemo(() => (backtest ? buildRows(backtest, range, forecast) : []), [backtest, range, forecast]);

  const name = market?.name ?? backtest?.name ?? symbol;
  const live = backtest?.live_model ?? "Ridge";
  const bench = backtest?.benchmark ?? "HAR";
  const hovered = hoverIndex !== null ? rows[hoverIndex] : undefined;
  const shown = hovered ?? rows[rows.length - 1];

  let body: React.ReactNode;
  if (loading && !backtest) {
    body = <Skeleton className="h-full w-full rounded-xl opacity-60" />;
  } else {
    body = (
      <div key={`${symbol}-${range}`} className="h-full animate-reveal">
        <VolChart rows={rows} range={range} showBench={showBench} onHover={setHoverIndex} />
      </div>
    );
  }

  // Untested markets get a compact note instead of an empty chart
  if (!loading && !backtest) {
    return (
      <Panel className="p-5" delay={120}>
        <PanelTitle>Volatility history</PanelTitle>
        <p className="mt-2 text-sm text-ink-faint">
          {symbol === "^VIX"
            ? "The VIX is itself a volatility index, so it doesn't get a volatility forecast."
            : `${name} doesn't have enough price history to test the forecasts yet (5+ years needed).`}
        </p>
      </Panel>
    );
  }

  const h = backtest?.headline;
  const better = h ? h.improvement_pct >= 0 : true;
  const significant = h?.dm_p !== null && h?.dm_p !== undefined && h.dm_p < 0.05;

  return (
    <Panel className="flex flex-col gap-4 p-5" delay={120}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <PanelTitle>Volatility history</PanelTitle>
          <p className="mt-1 max-w-xl text-xs leading-relaxed text-ink-faint">
            How much <span className="text-ink-soft">{name}</span> actually swung each week, against what the {live} model
            forecast for that week beforehand. Every past forecast used only data available at the time; the dot is next
            week&apos;s forecast.
          </p>
        </div>
        <Segmented label="Volatility range" size="xs" options={RANGES} value={range} onChange={setRange} />
      </div>

      {/* Readout: latest point, or the hovered one */}
      <div className="flex min-h-6 flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-faint">
        {shown && backtest ? (
          <>
            <span>Week after {formatDay(shown.date)}</span>
            {shown.actual !== undefined && (
              <span>
                Actual <span className="tabular-nums text-ink">{shown.actual.toFixed(1)}%</span>
              </span>
            )}
            {shown.live !== undefined && (
              <span>
                Forecast <span className="tabular-nums text-up">{shown.live.toFixed(1)}%</span>
              </span>
            )}
            {showBench && shown.bench !== undefined && (
              <span>
                {bench} <span className="tabular-nums text-sky-400">{shown.bench.toFixed(1)}%</span>
              </span>
            )}
            {shown.live === undefined && shown.next !== undefined && (
              <span>
                Next-week forecast <span className="tabular-nums text-up">{shown.next.toFixed(1)}%</span>
              </span>
            )}
          </>
        ) : (
          <span>&nbsp;</span>
        )}
        {loading && backtest && <span className="ml-auto animate-pulse">Updating…</span>}
      </div>

      <div className={`h-[260px] transition-opacity duration-300 ${loading && backtest ? "opacity-40" : ""}`}>{body}</div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-ink-soft">
          <Key color={ACTUAL} label="What happened" />
          <Key color={LIVE} label={`${live} forecast`} />
          <button
            type="button"
            onClick={() => setShowBench((value) => !value)}
            aria-pressed={showBench}
            className={`rounded-full border px-2 py-0.5 transition-colors ${
              showBench ? "border-sky-500/40 text-sky-300" : "border-line text-ink-faint hover:text-ink-soft"
            }`}
          >
            <Key color={BENCH} label={`${bench} benchmark`} dashed />
          </button>
        </div>
        {h && backtest && (
          <p className="text-[11px] leading-relaxed text-ink-faint sm:max-w-sm sm:text-right">
            On {backtest.name} since {backtest.test_start.slice(0, 4)}:{" "}
            <span className={better ? "text-up" : "text-down"}>
              {better
                ? `${h.improvement_pct.toFixed(0)}% less error than ${bench}`
                : `${Math.abs(h.improvement_pct).toFixed(0)}% more error than ${bench}`}
            </span>
            , better in {h.years_beating_benchmark}/{h.years} years{significant ? "" : " (not statistically significant)"}.
            Typical miss ±{h.median_abs_error_pts.toFixed(1)} pts.
          </p>
        )}
      </div>
    </Panel>
  );
}
