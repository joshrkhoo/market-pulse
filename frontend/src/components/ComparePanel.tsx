"use client";

import type { ComparisonResponse, ComparisonView, MarketSnapshot, Period } from "@/types/market";
import { BASE_CURRENCIES, COMPARISON_PERIODS, LOCAL_VIEW, MAX_COMPARISON_SYMBOLS } from "@/types/market";

import { formatReturn } from "@/lib/format";

import { ComparisonChart } from "./ComparisonChart";
import { Panel, PanelTitle, Segmented } from "./ui";

interface ComparePanelProps {
  symbols: string[];
  markets: MarketSnapshot[];
  colors: Record<string, string>;
  onRemove: (symbol: string) => void;
  onClear: () => void;
  period: Period;
  onPeriod: (period: Period) => void;
  view: ComparisonView;
  onView: (view: ComparisonView) => void;
  comparison: ComparisonResponse | null;
  loading: boolean;
}

// "Local" rebases each market in its own currency; a currency converts into it first
const VIEWS: { value: ComparisonView; label: string }[] = [
  { value: LOCAL_VIEW, label: "Local" },
  ...BASE_CURRENCIES.map((currency) => ({ value: currency, label: currency })),
];

/**
 * Multi-market performance: the compare set as removable chips (which double as the legend),
 * range and currency pickers, then the rebased chart and return cards
 */
export function ComparePanel({
  symbols,
  markets,
  colors,
  onRemove,
  onClear,
  period,
  onPeriod,
  view,
  onView,
  comparison,
  loading,
}: ComparePanelProps) {
  const nameOf = (symbol: string) => markets.find((market) => market.symbol === symbol)?.name ?? symbol;
  // Each chip shows its market's return over the range, in the chosen currency view
  const returnOf = (symbol: string): number | null => {
    const series = comparison?.series.find((item) => item.symbol === symbol);
    if (!series) return null;
    return view === LOCAL_VIEW ? series.local_return_pct : series.base_return_pct;
  };

  return (
    <Panel className="flex flex-col gap-4 p-5" delay={180}>
      <div className="flex flex-col gap-3 2xl:flex-row 2xl:items-start 2xl:justify-between">
        <div>
          <PanelTitle>Compare performance</PanelTitle>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-ink-faint">
            Rebased to 100 at the start of the range.{" "}
            {view === LOCAL_VIEW
              ? "Local view measures each market in its own currency."
              : `Converted into ${view} first, so the lines include currency moves.`}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center 2xl:flex-col 2xl:items-end">
          <Segmented
            label="Compare range"
            size="xs"
            options={COMPARISON_PERIODS.map((value) => ({ value, label: value }))}
            value={period}
            onChange={onPeriod}
          />
          <Segmented label="Currency" size="xs" options={VIEWS} value={view} onChange={onView} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {symbols.map((symbol) => {
          const change = returnOf(symbol);
          return (
            <span
              key={symbol}
              className="animate-fade-up inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas py-1 pl-2.5 pr-1 text-xs text-ink-soft"
            >
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: colors[symbol] }} />
              {nameOf(symbol)}
              {change !== null && (
                <span className={`tabular-nums ${change >= 0 ? "text-up" : "text-down"}`}>{formatReturn(change)}</span>
              )}
              <button
                type="button"
                onClick={() => onRemove(symbol)}
                aria-label={`Remove ${nameOf(symbol)} from comparison`}
                className="grid h-4 w-4 place-items-center rounded-full text-ink-faint transition-colors hover:bg-raised hover:text-ink"
              >
                ×
              </button>
            </span>
          );
        })}
        <span className="ml-1 text-[11px] text-ink-faint">
          {symbols.length}/{MAX_COMPARISON_SYMBOLS}
          {symbols.length === 0 ? " · press + next to a market to add it" : ""}
        </span>
        {symbols.length > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="ml-1 text-[11px] text-ink-faint underline-offset-2 transition-colors hover:text-ink hover:underline"
          >
            Clear
          </button>
        )}
      </div>

      {symbols.length === 0 ? (
        <div className="flex h-[320px] items-center justify-center rounded-xl border border-dashed border-line text-sm text-ink-faint">
          Add markets from the list to compare them here.
        </div>
      ) : (
        <ComparisonChart comparison={comparison} loading={loading} colors={colors} />
      )}
    </Panel>
  );
}
