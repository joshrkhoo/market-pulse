"use client";

import { useState } from "react";

import type { CategoryFilter, MarketSnapshot, VolatilityForecast } from "@/types/market";
import { CATEGORY_FILTERS } from "@/types/market";
import { formatDay, formatLevel, formatReturn, formatVol } from "@/lib/format";

import { Panel, PanelTitle, Segmented, Skeleton, Tip } from "./ui";

/**
 * The selected market's volatility: past month and week vs the model's next-week forecast,
 * plus what that means as a typical move. Bars ease to their new length when the market changes.
 */
export function VolatilityOutlook({
  market,
  forecast,
  model,
  horizonDays,
}: {
  market: MarketSnapshot | undefined;
  forecast: VolatilityForecast | undefined;
  model: string | undefined;
  horizonDays: number | undefined;
}) {
  // Plain label for visitors; the model's name is in the tooltip and the accuracy panel
  const aside = model ? (
    <Tip
      className="cursor-help text-[11px] text-ink-faint underline decoration-dotted decoration-line-strong underline-offset-2"
      content={`Machine-learning forecast from a ${model} regression on recent volatility, the day's high–low range and the VIX. ${model} beat five other models in a 21-year backtest.`}
    >
      ML forecast · next {horizonDays ?? 5} days
    </Tip>
  ) : null;

  if (!forecast) {
    return (
      <Panel className="p-4" delay={120}>
        <PanelTitle aside={aside}>Volatility outlook</PanelTitle>
        <p className="mt-3 text-sm text-ink-faint">
          {market
            ? `No forecast for ${market.name}: it needs three years of history and isn't a volatility index itself.`
            : "Loading…"}
        </p>
      </Panel>
    );
  }

  const days = horizonDays ?? 5;
  const rows = [
    { label: "Past month", value: forecast.realised_vol_1m, color: "bg-ink-faint" },
    { label: "Past week", value: forecast.realised_vol_1w, color: "bg-ink-soft" },
    { label: "Next week", value: forecast.forecast_vol_1w, color: "bg-ink" },
  ];
  const max = Math.max(...rows.map((row) => row.value)) || 1;

  // The forecast is annualised; scale it to the horizon and to one day (√time rule)
  const move = forecast.forecast_vol_1w * Math.sqrt(days / 252) * 100;
  const daily = (forecast.forecast_vol_1w / Math.sqrt(252)) * 100;
  const last = market?.last ?? null;
  const low = last !== null ? last * (1 - move / 100) : null;
  const high = last !== null ? last * (1 + move / 100) : null;

  // Compare with both past windows, so a forecast between them doesn't read as "calmer" or "choppier" outright
  const next = forecast.forecast_vol_1w;
  const aboveWeek = next > forecast.realised_vol_1w;
  const aboveMonth = next > forecast.realised_vol_1m;
  const pct = (base: number) => `${next >= base ? "+" : ""}${(((next - base) / base) * 100).toFixed(0)}%`;
  const badge =
    aboveWeek && aboveMonth
      ? { text: "↗ Choppier than past week and month", tone: "bg-amber-400/10 text-amber-300" }
      : !aboveWeek && !aboveMonth
        ? { text: "↘ Calmer than past week and month", tone: "bg-sky-400/10 text-sky-300" }
        : aboveWeek
          ? { text: "Choppier than last week, calmer than last month", tone: "bg-raised text-ink-soft" }
          : { text: "Calmer than last week, choppier than last month", tone: "bg-raised text-ink-soft" };

  return (
    <Panel className="p-4" delay={120}>
      <PanelTitle aside={aside}>Volatility outlook</PanelTitle>
      {market && (
        <p key={market.symbol} className="animate-fade-up mt-1 text-xs leading-relaxed text-ink-soft">
          How much <span className="font-medium text-ink">{market.name}</span> is expected to swing over the next{" "}
          {days} trading days.
        </p>
      )}

      <div className="mt-3">
        <Tip
          className="cursor-help"
          content={`Typical = one standard deviation: roughly 2 weeks in 3 should stay inside this range. Bigger moves still happen, especially around earnings or big news.`}
        >
          <span className="text-3xl font-semibold tracking-tight tabular-nums">±{move.toFixed(1)}%</span>
        </Tip>
        <div className="text-[11px] text-ink-faint">typical move over the next {days} days</div>
        {low !== null && high !== null && (
          <div className="mt-1 text-xs tabular-nums text-ink-soft">
            ≈ {formatLevel(low)} – {formatLevel(high)}{" "}
            <span className="text-ink-faint">
              from {formatLevel(last)} {market?.kind === "index" ? "pts" : market?.currency}
            </span>
          </div>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-[11px] text-ink-faint">
        <Tip
          content={`Next week vs past week ${pct(forecast.realised_vol_1w)}, vs past month ${pct(forecast.realised_vol_1m)}`}
          className={`cursor-help rounded-full px-2.5 py-1 font-medium ${badge.tone}`}
        >
          {badge.text}
        </Tip>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <div className="rounded-lg border border-line bg-canvas px-3 py-2">
          <div className="text-[11px] text-ink-faint">Typical day</div>
          <div className="text-sm tabular-nums">±{daily.toFixed(1)}%</div>
        </div>
        <Tip
          className="cursor-help rounded-lg border border-line bg-canvas px-3 py-2"
          content="The same forecast scaled to a year, the way professionals quote volatility. It isn't the move expected this week."
        >
          <span className="block text-[11px] text-ink-faint">Annualised vol</span>
          <span className="block text-sm tabular-nums">{formatVol(forecast.forecast_vol_1w)}</span>
        </Tip>
      </div>

      <div className="mt-4 flex flex-col gap-2.5">
        {rows.map((row) => (
          <div key={row.label} className="grid grid-cols-[72px_1fr_48px] items-center gap-2 text-xs">
            <span className="text-ink-faint">{row.label}</span>
            <div className="h-1.5 overflow-hidden rounded-full bg-raised">
              <div
                className={`h-full rounded-full ${row.color} transition-[width] duration-700 ease-out`}
                style={{ width: `${(row.value / max) * 100}%` }}
              />
            </div>
            <span className="text-right tabular-nums text-ink-soft">{formatVol(row.value)}</span>
          </div>
        ))}
        <span className="text-[10px] text-ink-faint">All three annualised, so they compare like for like</span>
      </div>

      <p className="mt-3 text-[11px] leading-relaxed text-ink-faint">
        This is the size of swings, not their direction. Every market gets its own forecast from a model fitted
        on its own price history, refreshed nightly (data to {formatDay(forecast.as_of)}).{" "}
        <a href="#accuracy" className="text-ink-soft underline decoration-line-strong underline-offset-2 transition-colors hover:text-ink">
          How accurate is this?
        </a>
      </p>
    </Panel>
  );
}

/**
 * Advancers vs decliners overall, then average move and up/down split for each group.
 * Clicking a group filters the watchlist to it.
 */
export function MarketBreadth({
  markets,
  onCategory,
}: {
  markets: MarketSnapshot[];
  onCategory: (value: CategoryFilter) => void;
}) {
  const priced = markets.filter((market) => market.daily_return_pct !== null);
  const upCount = priced.filter((market) => (market.daily_return_pct ?? 0) > 0).length;
  const upShare = priced.length ? (upCount / priced.length) * 100 : 50;

  const groups = CATEGORY_FILTERS.filter((tab) => tab.value !== "all").map((tab) => {
    const members = priced.filter((market) => market.category === tab.value);
    const ups = members.filter((market) => (market.daily_return_pct ?? 0) > 0).length;
    const avg = members.length
      ? members.reduce((sum, market) => sum + (market.daily_return_pct ?? 0), 0) / members.length
      : null;
    return { ...tab, avg, share: members.length ? (ups / members.length) * 100 : 50 };
  });

  return (
    <Panel className="p-4" delay={180}>
      <PanelTitle aside={<span className="text-[11px] text-ink-faint">today</span>}>Market breadth</PanelTitle>
      {priced.length === 0 ? (
        <Skeleton className="mt-4 h-24 w-full" />
      ) : (
        <>
          <div className="mt-3 flex justify-between text-[11px]">
            <span className="text-up">{upCount} up</span>
            <span className="text-down">{priced.length - upCount} down</span>
          </div>
          <div className="mt-1.5 flex h-1.5 gap-0.5 overflow-hidden rounded-full">
            <div className="rounded-full bg-up transition-[width] duration-700 ease-out" style={{ width: `${upShare}%` }} />
            <div className="flex-1 rounded-full bg-down" />
          </div>

          <div className="mt-4 flex flex-col">
            {groups.map((group) => (
              <button
                key={group.value}
                type="button"
                onClick={() => onCategory(group.value)}
                className="-mx-2 grid grid-cols-[1fr_64px_56px] items-center gap-3 rounded-md px-2 py-1.5 text-left text-xs transition-colors hover:bg-raised"
              >
                <span className="text-ink-soft">{group.label}</span>
                <div className="flex h-1 gap-px overflow-hidden rounded-full">
                  <div className="bg-up/80 transition-[width] duration-700" style={{ width: `${group.share}%` }} />
                  <div className="flex-1 bg-down/70" />
                </div>
                <span
                  className={`text-right tabular-nums ${
                    group.avg === null ? "text-ink-faint" : group.avg >= 0 ? "text-up" : "text-down"
                  }`}
                >
                  {formatReturn(group.avg)}
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </Panel>
  );
}

/**
 * Biggest daily gainers or losers across every market; click one to chart it
 */
export function TopMovers({
  markets,
  onSelect,
}: {
  markets: MarketSnapshot[];
  onSelect: (symbol: string) => void;
}) {
  const [side, setSide] = useState<"up" | "down">("up");
  const priced = markets.filter((market) => market.daily_return_pct !== null);
  const sorted = [...priced].sort((a, b) =>
    side === "up"
      ? (b.daily_return_pct ?? 0) - (a.daily_return_pct ?? 0)
      : (a.daily_return_pct ?? 0) - (b.daily_return_pct ?? 0),
  );
  const top = sorted.slice(0, 5);
  const scale = Math.max(...top.map((market) => Math.abs(market.daily_return_pct ?? 0)), 0.01);

  return (
    <Panel className="p-4" delay={240}>
      <PanelTitle
        aside={
          <Segmented
            label="Movers"
            size="xs"
            value={side}
            onChange={setSide}
            options={[
              { value: "up", label: "Gainers" },
              { value: "down", label: "Losers" },
            ]}
          />
        }
      >
        Top movers
      </PanelTitle>
      <div key={side} className="mt-3 flex flex-col">
        {top.length === 0 && <Skeleton className="h-28 w-full" />}
        {top.map((market, index) => {
          const value = market.daily_return_pct ?? 0;
          return (
            <button
              key={market.symbol}
              type="button"
              onClick={() => onSelect(market.symbol)}
              className="animate-fade-up group -mx-2 flex items-center gap-3 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-raised"
              style={{ animationDelay: `${index * 40}ms` }}
            >
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-medium text-ink">{market.name}</div>
                <div className="mt-1.5 h-[3px] overflow-hidden rounded-full bg-raised">
                  <div
                    className={`h-full rounded-full ${value >= 0 ? "bg-up/50" : "bg-down/50"}`}
                    style={{ width: `${(Math.abs(value) / scale) * 100}%` }}
                  />
                </div>
              </div>
              <span className={`text-xs tabular-nums ${value >= 0 ? "text-up" : "text-down"}`}>
                {formatReturn(value)}
              </span>
            </button>
          );
        })}
      </div>
    </Panel>
  );
}

/**
 * One line per exchange region, taken from the index list: open now, or when it next opens
 */
export function Sessions({ markets }: { markets: MarketSnapshot[] }) {
  const seen = new Set<string>();
  const regions = markets
    .filter((market) => market.category === "index" && market.symbol !== "^VIX")
    .filter((market) => (seen.has(market.region) ? false : (seen.add(market.region), true)));

  return (
    <Panel className="p-4" delay={300}>
      <PanelTitle>Exchanges</PanelTitle>
      <div className="mt-3 flex flex-col gap-2">
        {regions.length === 0 && <Skeleton className="h-24 w-full" />}
        {regions.map((market) => (
          <div key={market.region} className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-2 text-ink-soft">
              <span className={`h-1.5 w-1.5 rounded-full ${market.is_open ? "animate-live bg-up" : "bg-ink-faint/60"}`} />
              {market.region}
            </span>
            <span className={market.is_open ? "text-up" : "text-ink-faint"}>{market.session_note}</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}
