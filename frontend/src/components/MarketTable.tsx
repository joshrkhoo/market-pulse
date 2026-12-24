"use client";

import type { MarketSnapshot, VolatilityForecast } from "@/types/market";
import { MAX_COMPARISON_SYMBOLS } from "@/types/market";
import {
  formatLevel,
  formatReturn,
  formatTimestamp,
  formatVol,
  quoteNoun,
  returnColor,
} from "@/lib/format";

interface MarketTableProps {
  markets: MarketSnapshot[];
  /** Row clicked for the single-asset detail chart */
  selectedSymbol: string;
  onSelect: (symbol: string) => void;
  /** Symbols ticked for the multi-asset comparison chart */
  compareSymbols: string[];
  onToggleCompare: (symbol: string) => void;
  /** Precomputed next-week volatility forecasts keyed by symbol (may be empty) */
  volatility: Record<string, VolatilityForecast>;
}

/**
 * Past-month realised volatility and the model's forecast for next week.
 * The arrow shows whether the model expects things to get calmer or wilder.
 */
function VolatilityCell({ forecast }: { forecast: VolatilityForecast | undefined }) {
  if (!forecast) {
    return <span className="text-zinc-600">—</span>;
  }
  const rising = forecast.forecast_vol_1w > forecast.realised_vol_1m;
  return (
    <span
      title={`Past month ${formatVol(forecast.realised_vol_1m)} · past week ${formatVol(
        forecast.realised_vol_1w,
      )} · forecast for next week ${formatVol(forecast.forecast_vol_1w)} (data to ${forecast.as_of})`}
    >
      <span className="text-zinc-400">{formatVol(forecast.realised_vol_1m)}</span>
      <span className={`mx-1 ${rising ? "text-amber-400" : "text-sky-400"}`}>{rising ? "↗" : "↘"}</span>
      <span className="text-zinc-100">{formatVol(forecast.forecast_vol_1w)}</span>
    </span>
  );
}

/**
 * Open/closed badge using regular exchange hours from the API
 */
function SessionBadge({ isOpen, note }: { isOpen: boolean; note: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
        isOpen
          ? "bg-emerald-950 text-emerald-300 ring-1 ring-emerald-800"
          : "bg-zinc-800 text-zinc-400 ring-1 ring-zinc-700"
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${isOpen ? "bg-emerald-400" : "bg-zinc-500"}`} />
      {isOpen ? "Open" : "Closed"}
      <span className="font-normal text-zinc-500">· {note}</span>
    </span>
  );
}

/**
 * A table of tickers. Current quotes auto-refresh with the dashboard poll cycle.
 * Indexes show a Level; stocks show a Price. Open/Close are session values.
 * Clicking a row opens the single-asset chart; the checkbox adds it to the comparison set.
 */
export function MarketTable({
  markets,
  selectedSymbol,
  onSelect,
  compareSymbols,
  onToggleCompare,
  volatility,
}: MarketTableProps) {
  // At the cap, only already-ticked rows stay interactive
  const capReached = compareSymbols.length >= MAX_COMPARISON_SYMBOLS;
  return (
    <div className="overflow-x-auto overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/60">
      <table className="w-full min-w-[880px] text-left text-sm">
        <thead className="border-b border-zinc-800 bg-zinc-900 text-xs uppercase tracking-wide text-zinc-400">
          <tr>
            <th className="px-4 py-3 font-medium">Compare</th>
            <th className="px-4 py-3 font-medium">Market</th>
            <th className="px-4 py-3 font-medium text-right">Current</th>
            <th className="px-4 py-3 font-medium text-right">Open</th>
            <th className="px-4 py-3 font-medium text-right">Close</th>
            <th className="px-4 py-3 font-medium text-right">Daily</th>
            <th
              className="px-4 py-3 font-medium text-right"
              title="Annualised volatility: realised over the past month → model forecast for next week"
            >
              Volatility
              <div className="whitespace-nowrap text-[10px] font-normal normal-case tracking-normal text-zinc-500">
                past month → next week
              </div>
            </th>
            <th className="hidden px-4 py-3 font-medium text-right md:table-cell">Updated</th>
          </tr>
        </thead>
        <tbody>
          {markets.map((market) => {
            const isSelected = market.symbol === selectedSymbol;
            const isCompared = compareSymbols.includes(market.symbol);
            // Disable ticking new rows once the cap is hit; unticking stays allowed
            const checkboxDisabled = capReached && !isCompared;
            const noun = quoteNoun(market.kind);
            return (
              <tr
                key={market.symbol}
                onClick={() => onSelect(market.symbol)}
                className={`cursor-pointer border-b border-zinc-800/80 transition-colors last:border-0 hover:bg-zinc-800/50 ${
                  isSelected ? "bg-sky-950/40" : ""
                }`}
              >
                <td className="px-4 py-3">
                  <input
                    type="checkbox"
                    checked={isCompared}
                    disabled={checkboxDisabled}
                    aria-label={`Compare ${market.name}`}
                    title={
                      checkboxDisabled
                        ? `Comparing up to ${MAX_COMPARISON_SYMBOLS} markets`
                        : undefined
                    }
                    // Stop the row click so ticking does not also change the detail chart
                    onClick={(event) => event.stopPropagation()}
                    onChange={() => onToggleCompare(market.symbol)}
                    className="h-4 w-4 cursor-pointer accent-sky-500 disabled:cursor-not-allowed disabled:opacity-40"
                  />
                </td>
                <td className="px-4 py-3">
                  <div className="font-medium text-zinc-100">
                    {market.name}
                    <span className="ml-2 font-mono text-xs font-normal text-zinc-500">
                      {market.symbol}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <span className="text-xs text-zinc-500">{market.region}</span>
                    <SessionBadge isOpen={market.is_open} note={market.session_note} />
                  </div>
                  {market.error && (
                    <div className="mt-1 text-xs text-amber-400">{market.error}</div>
                  )}
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="font-mono text-zinc-100">{formatLevel(market.last)}</div>
                  <div className="text-[11px] uppercase tracking-wide text-zinc-500">{noun}</div>
                </td>
                <td className="px-4 py-3 text-right font-mono text-zinc-300">
                  {formatLevel(market.open)}
                </td>
                <td className="px-4 py-3 text-right font-mono text-zinc-300">
                  {formatLevel(market.close)}
                </td>
                <td className={`px-4 py-3 text-right font-mono ${returnColor(market.daily_return_pct)}`}>
                  {formatReturn(market.daily_return_pct)}
                </td>
                <td className="px-4 py-3 text-right font-mono text-sm">
                  <VolatilityCell forecast={volatility[market.symbol]} />
                </td>
                <td className="hidden px-4 py-3 text-right text-xs text-zinc-500 md:table-cell">
                  {formatTimestamp(market.updated_at)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
