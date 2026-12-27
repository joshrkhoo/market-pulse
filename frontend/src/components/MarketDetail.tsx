"use client";

import type { MarketHistoryResponse, MarketSnapshot, Period, VolatilityForecast } from "@/types/market";
import { MAX_COMPARISON_SYMBOLS, PERIODS } from "@/types/market";
import { formatLevel, formatVol, quoteNoun } from "@/lib/format";

import { MarketChart } from "./MarketChart";
import { ChangePill, Panel, Segmented, Skeleton } from "./ui";

interface MarketDetailProps {
  market: MarketSnapshot | undefined;
  symbol: string;
  history: MarketHistoryResponse | null;
  historyLoading: boolean;
  period: Period;
  onPeriod: (period: Period) => void;
  forecast: VolatilityForecast | undefined;
  compared: boolean;
  compareFull: boolean;
  onToggleCompare: (symbol: string) => void;
  tick: "up" | "down" | undefined;
  tickId: number;
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] text-ink-faint">{label}</div>
      <div className="mt-0.5 truncate text-sm text-ink tabular-nums">{children}</div>
    </div>
  );
}

/**
 * The selected market: name, big live quote, key stats, range picker and price chart
 */
export function MarketDetail({
  market,
  symbol,
  history,
  historyLoading,
  period,
  onPeriod,
  forecast,
  compared,
  compareFull,
  onToggleCompare,
  tick,
  tickId,
}: MarketDetailProps) {
  const rising = forecast ? forecast.forecast_vol_1w > forecast.realised_vol_1m : false;

  return (
    <Panel className="flex flex-col" delay={60}>
      <div className="flex flex-col gap-5 border-b border-line p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <h1 className="text-xl font-semibold tracking-tight text-ink">{symbol.replace(/^\^/, "")}</h1>
              {market && (
                <span className="text-sm text-ink-faint">
                  / {market.region} · {market.currency}
                </span>
              )}
            </div>
            {market ? (
              <p key={market.symbol} className="animate-fade-up text-sm text-ink-soft">
                {market.name}
              </p>
            ) : (
              <Skeleton className="mt-1 h-4 w-40" />
            )}
          </div>

          <div className="flex items-center gap-2">
            {market && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                  market.is_open ? "border-up/30 text-up" : "border-line text-ink-soft"
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${market.is_open ? "animate-live bg-up" : "bg-ink-faint"}`} />
                {market.is_open ? "Open" : "Closed"}
                <span className="text-ink-faint">· {market.session_note}</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => onToggleCompare(symbol)}
              disabled={!compared && compareFull}
              title={!compared && compareFull ? `Comparing up to ${MAX_COMPARISON_SYMBOLS} markets` : undefined}
              className={`rounded-full border px-3 py-1 text-[11px] font-medium transition-all duration-200 disabled:cursor-not-allowed disabled:opacity-40 ${
                compared
                  ? "border-ink bg-ink text-canvas hover:bg-ink-soft"
                  : "border-line-strong text-ink-soft hover:border-ink-soft hover:text-ink"
              }`}
            >
              {compared ? "✓ Comparing" : "+ Compare"}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
          <div className="flex items-center gap-3">
            {market ? (
              <span
                key={`${market.symbol}-${tickId}`}
                className={`-mx-1.5 rounded-lg px-1.5 text-4xl font-semibold tracking-tight text-ink tabular-nums sm:text-[44px] ${
                  tick === "up" ? "animate-flash-up" : tick === "down" ? "animate-flash-down" : ""
                }`}
              >
                {formatLevel(market.last)}
              </span>
            ) : (
              <Skeleton className="h-11 w-48" />
            )}
            {market && <ChangePill value={market.daily_return_pct} className="text-sm" />}
          </div>

          <div className="grid grid-cols-3 gap-x-6 gap-y-3 sm:grid-cols-5">
            <Stat label="Open">{market ? formatLevel(market.open) : "—"}</Stat>
            <Stat label="Close">{market ? formatLevel(market.close) : "—"}</Stat>
            <Stat label="Quote">{market ? quoteNoun(market.kind) : "—"}</Stat>
            <Stat label="Ann. vol · 1M">{formatVol(forecast?.realised_vol_1m)}</Stat>
            {/* Same headline as the outlook card: the typical move over the forecast horizon, not annualised */}
            <Stat label="Typical move · 5D">
              {forecast ? (
                <span className={rising ? "text-amber-300" : "text-sky-300"}>
                  {rising ? "↗" : "↘"} ±{(forecast.forecast_vol_1w * Math.sqrt(5 / 252) * 100).toFixed(1)}%
                </span>
              ) : (
                "—"
              )}
            </Stat>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 px-5 pt-4">
        <Segmented
          label="Chart range"
          options={PERIODS.map((value) => ({ value, label: value }))}
          value={period}
          onChange={onPeriod}
          size="xs"
        />
      </div>
      <div className="h-[340px] px-3 pb-3 pt-2 sm:h-[380px]">
        <MarketChart history={history} loading={historyLoading} />
      </div>
    </Panel>
  );
}
