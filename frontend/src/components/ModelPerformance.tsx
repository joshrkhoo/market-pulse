"use client";

import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type { BacktestPoint, BacktestResponse, MarketAccuracyResponse } from "@/types/market";
import { getMarketAccuracy } from "@/lib/api";

import { Panel, PanelTitle, Segmented, Skeleton } from "./ui";

type View = "crash" | "recent" | "yearly" | "models";

const ACTUAL = "#8b8b96";
const BENCH = "#38bdf8";
const LIVE = "#22c55e";

const axis = { stroke: "#63636e", fontSize: 11, tickLine: false, axisLine: false } as const;

function Stat({ value, label, accent = false }: { value: string; label: string; accent?: boolean }) {
  return (
    <div className="rounded-xl border border-line bg-canvas px-3.5 py-3">
      <div className={`text-2xl font-semibold tracking-tight tabular-nums ${accent ? "text-up" : "text-ink"}`}>{value}</div>
      <div className="mt-0.5 text-[11px] leading-snug text-ink-faint">{label}</div>
    </div>
  );
}

function Legend({ items }: { items: { color: string; label: string; dashed?: boolean }[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-soft">
      {items.map((item) => (
        <span key={item.label} className="flex items-center gap-1.5">
          <span
            className="h-0.5 w-4 rounded-full"
            style={{
              background: item.dashed
                ? `repeating-linear-gradient(90deg, ${item.color} 0 3px, transparent 3px 5px)`
                : item.color,
            }}
          />
          {item.label}
        </span>
      ))}
    </div>
  );
}

interface Row {
  dataKey?: string | number;
  name?: string | number;
  value?: number | string;
  color?: string;
}

function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: readonly Row[]; label?: string | number }) {
  if (!active || !payload?.length) return null;
  const date = new Date(String(label));
  return (
    <div className="rounded-xl border border-line-strong bg-canvas/95 px-3 py-2.5 text-xs shadow-2xl backdrop-blur">
      <div className="mb-1 text-[11px] text-ink-faint">
        {date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
      </div>
      {payload.map((row) => (
        <div key={String(row.dataKey)} className="flex items-center justify-between gap-6 py-0.5">
          <span className="flex items-center gap-2 text-ink-soft">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: row.color }} />
            {row.name}
          </span>
          <span className="tabular-nums text-ink">{Number(row.value).toFixed(1)}%</span>
        </div>
      ))}
    </div>
  );
}

/**
 * Forecast vs what actually happened, as annualised volatility, over one window
 */
function ForecastChart({ points, live, benchmark, monthly }: { points: BacktestPoint[]; live: string; benchmark: string; monthly: boolean }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={points} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
        <CartesianGrid stroke="#1f1f24" vertical={false} />
        <XAxis
          dataKey="date"
          {...axis}
          minTickGap={40}
          tickMargin={8}
          tickFormatter={(value) =>
            new Date(String(value)).toLocaleDateString("en-US", monthly ? { month: "short", day: "numeric" } : { month: "short", year: "2-digit" })
          }
        />
        <YAxis {...axis} orientation="right" width={40} tickFormatter={(value: number) => `${value}%`} />
        <Tooltip isAnimationActive={false} cursor={{ stroke: "#63636e", strokeDasharray: "3 3" }} content={(props) => (
          <ChartTooltip active={props.active} payload={props.payload as readonly Row[] | undefined} label={props.label as string | undefined} />
        )} />
        <Line dataKey="actual" name="What happened" stroke={ACTUAL} strokeWidth={1.1} dot={false} isAnimationActive={false} />
        <Line dataKey={benchmark} name={`${benchmark} benchmark`} stroke={BENCH} strokeWidth={1.4} strokeDasharray="4 3" dot={false} isAnimationActive={false} />
        <Line dataKey={live} name={`${live} (live)`} stroke={LIVE} strokeWidth={2} dot={false} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

/**
 * The evidence behind the volatility forecasts: walk-forward results on the S&P 500,
 * as headline numbers, forecast-vs-actual charts, per-year gains and a model table
 */
export function ModelPerformance({ backtest }: { backtest: BacktestResponse | null }) {
  const [view, setView] = useState<View>("crash");
  const [accuracy, setAccuracy] = useState<MarketAccuracyResponse | null>(null);

  // Per-market results only add a sentence here, so a failure just leaves it out
  useEffect(() => {
    getMarketAccuracy()
      .then(setAccuracy)
      .catch(() => setAccuracy(null));
  }, []);
  const beat = accuracy?.markets.filter((market) => market.headline.improvement_pct > 0).length ?? 0;

  if (!backtest) {
    return (
      <Panel id="accuracy" className="p-5" delay={240}>
        <PanelTitle>How accurate are the forecasts?</PanelTitle>
        <Skeleton className="mt-4 h-72 w-full" />
      </Panel>
    );
  }

  const { headline, live_model: live, benchmark } = backtest;
  const firstYear = backtest.test_start.slice(0, 4);
  const lastYear = backtest.test_end.slice(0, 4);
  // Bars span ±20%; the naive model's much larger loss is clamped so the useful gains stay visible
  const barScale = 20;

  return (
    <Panel id="accuracy" className="flex flex-col gap-4 p-5" delay={240}>
      <div className="flex flex-col gap-1">
        <PanelTitle
          aside={
            <span className="text-[11px] text-ink-faint">
              {backtest.name} · {firstYear}–{lastYear} · out of sample
            </span>
          }
        >
          How accurate are the forecasts?
        </PanelTitle>
        <p className="max-w-2xl text-xs leading-relaxed text-ink-faint">
          Six models were tested on {backtest.forecasts.toLocaleString()} weekly-volatility forecasts for the{" "}
          {backtest.name}, the market with the longest clean history. Every year was predicted using only data from
          before it. {live} won, so the same {live} model now runs for every market on the dashboard, fitted
          separately on each one&apos;s own history.
          {accuracy && (
            <>
              {" "}
              Tested the same way on each market, it beat {accuracy.benchmark} on{" "}
              <span className="text-ink-soft">
                {beat} of {accuracy.markets.length}
              </span>
              . Pick any market to see its own record in Volatility history.
            </>
          )}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat accent value={`${headline.improvement_pct.toFixed(0)}%`} label={`less forecast error than the ${benchmark} benchmark`} />
        <Stat value={`${headline.years_beating_benchmark}/${headline.years}`} label={`test years where ${live} beat ${benchmark}`} />
        <Stat value={`±${headline.median_abs_error_pts.toFixed(1)}`} label="vol points: the typical miss" />
        <Stat value={backtest.models.length.toString()} label="models compared, from naive to LightGBM" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="Backtest view"
          size="xs"
          value={view}
          onChange={setView}
          options={[
            { value: "crash", label: "2020 crash" },
            { value: "recent", label: "Last 12 months" },
            { value: "yearly", label: "By year" },
            { value: "models", label: "All models" },
          ]}
        />
        {(view === "crash" || view === "recent") && (
          <Legend
            items={[
              { color: ACTUAL, label: "What happened" },
              { color: BENCH, label: `${benchmark} benchmark`, dashed: true },
              { color: LIVE, label: `${live} (live)` },
            ]}
          />
        )}
        {view === "yearly" && <span className="text-[11px] text-ink-faint">Error reduction vs {benchmark}, % (above 0 = better)</span>}
      </div>

      <div key={view} className="animate-fade-up">
        {view === "crash" && (
          <div className="h-[280px] animate-reveal">
            <ForecastChart points={backtest.crash} live={live} benchmark={benchmark} monthly />
          </div>
        )}
        {view === "recent" && (
          <div className="h-[280px] animate-reveal">
            <ForecastChart points={backtest.recent} live={live} benchmark={benchmark} monthly={false} />
          </div>
        )}
        {view === "yearly" && (
          <div className="h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={backtest.yearly} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#1f1f24" vertical={false} />
                <XAxis dataKey="year" {...axis} interval="preserveStartEnd" minTickGap={8} tickMargin={8} />
                <YAxis {...axis} orientation="right" width={40} tickFormatter={(value: number) => `${value}%`} />
                <ReferenceLine y={0} stroke="#63636e" />
                <Tooltip
                  cursor={{ fill: "#16161a" }}
                  content={({ active, payload }) => {
                    const year = active && payload?.[0] ? (payload[0].payload as BacktestResponse["yearly"][number]) : null;
                    if (!year) return null;
                    return (
                      <div className="rounded-xl border border-line-strong bg-canvas/95 px-3 py-2.5 text-xs shadow-2xl">
                        <div className="text-[11px] text-ink-faint">{year.year}</div>
                        <div className={year.improvement_pct >= 0 ? "text-up" : "text-down"}>
                          {year.improvement_pct >= 0 ? "+" : ""}
                          {year.improvement_pct.toFixed(1)}% vs {benchmark}
                        </div>
                        <div className="mt-1 text-ink-faint">
                          QLIKE {live} {year.qlike[live]?.toFixed(3)} · {benchmark} {year.qlike[benchmark]?.toFixed(3)}
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="improvement_pct" radius={[4, 4, 0, 0]} animationDuration={600} animationEasing="ease-out">
                  {backtest.yearly.map((year) => (
                    <Cell key={year.year} fill={year.improvement_pct >= 0 ? LIVE : "#f43f5e"} fillOpacity={0.85} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
        {view === "models" && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-[13px]">
              <thead className="text-[11px] text-ink-faint">
                <tr>
                  <th className="px-3 py-2 font-normal">Model</th>
                  <th className="px-3 py-2 font-normal">vs {benchmark}</th>
                  <th className="px-3 py-2 text-right font-normal">QLIKE</th>
                  <th className="px-3 py-2 text-right font-normal">RMSE (vol pts)</th>
                  <th className="px-3 py-2 text-right font-normal">Years better</th>
                  <th className="px-3 py-2 text-right font-normal">Significant?</th>
                </tr>
              </thead>
              <tbody>
                {backtest.models.map((model, index) => {
                  const gain = -model.vs_benchmark_pct;
                  const isBench = model.name === benchmark;
                  return (
                    <tr
                      key={model.name}
                      className={`animate-fade-up [&>td:first-child]:rounded-l-lg [&>td:last-child]:rounded-r-lg ${
                        model.name === live ? "bg-up/5" : ""
                      }`}
                      style={{ animationDelay: `${index * 40}ms` }}
                    >
                      <td className="px-3 py-2.5">
                        <span className="font-medium text-ink">{model.name}</span>
                        {model.name === live && (
                          <span className="ml-2 rounded bg-up/15 px-1.5 py-0.5 text-[10px] font-medium text-up">LIVE</span>
                        )}
                        {isBench && <span className="ml-2 text-[11px] text-ink-faint">benchmark</span>}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          {/* Diverging bar: right of centre is better than the benchmark */}
                          <div className="relative h-1.5 w-28 rounded-full bg-raised">
                            <span className="absolute inset-y-0 left-1/2 w-px bg-line-strong" />
                            {!isBench && (
                              <span
                                className={`absolute inset-y-0 rounded-full ${gain >= 0 ? "left-1/2 bg-up" : "right-1/2 bg-down"}`}
                                style={{ width: `${Math.min(50, (Math.abs(gain) / barScale) * 50)}%` }}
                              />
                            )}
                          </div>
                          <span className={`w-14 text-xs tabular-nums ${isBench ? "text-ink-faint" : gain >= 0 ? "text-up" : "text-down"}`}>
                            {isBench ? "—" : `${gain >= 0 ? "+" : ""}${gain.toFixed(1)}%`}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-ink-soft">{model.qlike.toFixed(3)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-ink-soft">{model.rmse_vol_pts.toFixed(1)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-ink-soft">
                        {isBench ? "—" : `${model.years_beating_benchmark}/${headline.years}`}
                      </td>
                      <td className="px-3 py-2.5 text-right text-xs">
                        {model.dm_p === null ? (
                          <span className="text-ink-faint">—</span>
                        ) : model.dm_p < 0.05 ? (
                          <span className={gain >= 0 ? "text-up" : "text-down"}>Yes · p {model.dm_p < 0.001 ? "< 0.001" : model.dm_p.toFixed(3)}</span>
                        ) : (
                          <span className="text-ink-faint">No · p {model.dm_p.toFixed(2)}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <details className="group rounded-xl border border-line bg-canvas px-4 py-3 text-xs text-ink-soft">
        <summary className="flex cursor-pointer list-none items-center justify-between text-ink [&::-webkit-details-marker]:hidden">
          How it was tested
          <span className="text-ink-faint transition-transform duration-200 group-open:rotate-45">+</span>
        </summary>
        <ul className="mt-3 flex list-disc flex-col gap-1.5 pl-4 leading-relaxed text-ink-faint">
          <li>
            <span className="text-ink-soft">Target:</span> the S&amp;P 500&apos;s realised volatility over the next{" "}
            {backtest.horizon_days} trading days.
          </li>
          <li>
            <span className="text-ink-soft">Walk-forward:</span> each year is forecast by models trained only on earlier
            years (at least 15), with a gap so no training row overlaps the week being predicted.
          </li>
          <li>
            <span className="text-ink-soft">Score:</span> QLIKE, the standard loss for volatility forecasts. It punishes
            under-predicting risk more than over-predicting. Lower is better.
          </li>
          <li>
            <span className="text-ink-soft">Significance:</span> a Diebold–Mariano test checks whether each model&apos;s gain
            over {benchmark} is more than luck.
          </li>
          <li>
            <span className="text-ink-soft">{live} inputs:</span> past day, week and month volatility (the HAR terms),
            intraday high–low range, and the VIX.
          </li>
        </ul>
      </details>
    </Panel>
  );
}
