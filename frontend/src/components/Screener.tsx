"use client";

import { useState } from "react";

import type { MarketSnapshot, VolatilityForecast } from "@/types/market";
import { formatLevel, formatReturn, formatVol } from "@/lib/format";

import { Panel, PanelTitle, Tip } from "./ui";

type SortKey = "name" | "last" | "change" | "vol" | "forecast";

interface ScreenerProps {
  title: string;
  markets: MarketSnapshot[];
  volatility: Record<string, VolatilityForecast>;
  selectedSymbol: string;
  onSelect: (symbol: string) => void;
}

// Calendar date in UTC so it doesn't shift a day in western time zones, e.g. "Dec 24"
function formatDay(value: string): string {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
}

/**
 * Next-week volatility forecast; the arrow says choppier or calmer than the past month
 */
function VolatilityCell({ forecast }: { forecast: VolatilityForecast | undefined }) {
  if (!forecast) return <span className="text-ink-faint">—</span>;
  const rising = forecast.forecast_vol_1w > forecast.realised_vol_1m;
  return (
    <Tip
      className="cursor-help whitespace-nowrap"
      content={
        <>
          <span className="grid grid-cols-[auto_auto] gap-x-4 gap-y-0.5 tabular-nums">
            <span>Past month</span>
            <span className="text-right text-ink">{formatVol(forecast.realised_vol_1m)}</span>
            <span>Past week</span>
            <span className="text-right text-ink">{formatVol(forecast.realised_vol_1w)}</span>
            <span>Next week</span>
            <span className={`text-right font-medium ${rising ? "text-amber-300" : "text-sky-300"}`}>
              {formatVol(forecast.forecast_vol_1w)}
            </span>
          </span>
          <span className="mt-1.5 block whitespace-nowrap border-t border-line pt-1.5 text-[11px] text-ink-faint">
            Swings expected to {rising ? "grow" : "shrink"} · data to {formatDay(forecast.as_of)}
          </span>
        </>
      }
    >
      <span className={`mr-1.5 ${rising ? "text-amber-300" : "text-sky-300"}`}>{rising ? "↗" : "↘"}</span>
      <span className="text-ink">{formatVol(forecast.forecast_vol_1w)}</span>
    </Tip>
  );
}

/**
 * Sortable table of the current group with session, daily move and the volatility forecast
 */
export function Screener({ title, markets, volatility, selectedSymbol, onSelect }: ScreenerProps) {
  // null keeps the backend's curated order
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean } | null>(null);

  const value = (market: MarketSnapshot, key: SortKey): number | string | null => {
    const forecast = volatility[market.symbol];
    switch (key) {
      case "name":
        return market.name;
      case "last":
        return market.last;
      case "change":
        return market.daily_return_pct;
      case "vol":
        return forecast?.realised_vol_1m ?? null;
      case "forecast":
        // Sort by expected change in volatility: most "choppier" first when descending
        return forecast ? forecast.forecast_vol_1w / forecast.realised_vol_1m : null;
    }
  };

  const rows = sort
    ? [...markets].sort((a, b) => {
        const x = value(a, sort.key);
        const y = value(b, sort.key);
        // Missing values always sink to the bottom
        if (x === null) return 1;
        if (y === null) return -1;
        const cmp = typeof x === "string" ? x.localeCompare(String(y)) : x - Number(y);
        return sort.desc ? -cmp : cmp;
      })
    : markets;

  const header = (key: SortKey, label: React.ReactNode, align = "text-right") => {
    const active = sort?.key === key;
    return (
      <th className={`px-3 py-2.5 font-normal ${align}`}>
        <button
          type="button"
          onClick={() =>
            setSort((current) =>
              current?.key !== key ? { key, desc: key !== "name" } : current.desc ? { key, desc: false } : null,
            )
          }
          className={`inline-flex items-center gap-1 whitespace-nowrap transition-colors hover:text-ink ${active ? "text-ink" : ""}`}
        >
          {label}
          <span className={`text-[9px] transition-opacity ${active ? "opacity-100" : "opacity-0"}`}>
            {sort?.desc ? "▼" : "▲"}
          </span>
        </button>
      </th>
    );
  };

  return (
    <Panel className="flex flex-col" delay={120}>
      <div className="px-5 pt-4">
        <PanelTitle aside={<span className="text-[11px] text-ink-faint">{markets.length} markets · click a header to sort</span>}>
          {title}
        </PanelTitle>
      </div>
      <div className="mt-2 max-h-[460px] overflow-auto px-2 pb-2">
        <table className="w-full min-w-[640px] text-left text-[13px]">
          <thead className="sticky top-0 z-10 bg-panel text-[11px] text-ink-faint">
            <tr>
              {header("name", "Market", "text-left")}
              {header("last", "Last")}
              <th className="px-3 py-2.5 text-right font-normal">Open</th>
              {header("change", "Day")}
              {header("vol", "Vol · 1M")}
              {header("forecast", "Next week")}
              <th className="hidden px-3 py-2.5 text-right font-normal md:table-cell">Session</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((market) => {
              const change = market.daily_return_pct;
              return (
                <tr
                  key={market.symbol}
                  onClick={() => onSelect(market.symbol)}
                  className={`cursor-pointer transition-colors [&>td:first-child]:rounded-l-lg [&>td:last-child]:rounded-r-lg ${
                    market.symbol === selectedSymbol ? "bg-raised" : "hover:bg-raised/60"
                  }`}
                >
                  <td className="px-3 py-2.5">
                    <div className="font-medium text-ink">{market.name}</div>
                    <div className="font-mono text-[11px] text-ink-faint">
                      {market.symbol}
                      {market.error && <span className="ml-2 font-sans text-amber-300">{market.error}</span>}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-ink">{formatLevel(market.last)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-ink-soft">{formatLevel(market.open)}</td>
                  <td
                    className={`px-3 py-2.5 text-right tabular-nums ${
                      change === null ? "text-ink-faint" : change >= 0 ? "text-up" : "text-down"
                    }`}
                  >
                    {formatReturn(change)}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-ink-soft">
                    {formatVol(volatility[market.symbol]?.realised_vol_1m)}
                  </td>
                  <td className="px-3 py-2.5 text-right text-xs tabular-nums">
                    <VolatilityCell forecast={volatility[market.symbol]} />
                  </td>
                  <td className="hidden px-3 py-2.5 text-right text-xs md:table-cell">
                    <span className={market.is_open ? "text-up" : "text-ink-faint"}>
                      {market.is_open ? "Open" : "Closed"}
                    </span>
                    <span className="text-ink-faint"> · {market.session_note}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
