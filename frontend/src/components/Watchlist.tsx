"use client";

import { useEffect, useRef } from "react";

import type { CategoryFilter as CategoryFilterValue, MarketSnapshot } from "@/types/market";
import { CATEGORY_FILTERS, MAX_COMPARISON_SYMBOLS } from "@/types/market";
import { formatLevel, formatReturn } from "@/lib/format";

import { Skeleton } from "./ui";

/** Direction of the last quote change per symbol, used to flash the price */
export type Ticks = Record<string, "up" | "down">;

interface WatchlistProps {
  markets: MarketSnapshot[];
  /** Markets after the category/search filter, in display order */
  visible: MarketSnapshot[];
  loading: boolean;
  category: CategoryFilterValue;
  onCategory: (value: CategoryFilterValue) => void;
  query: string;
  onQuery: (value: string) => void;
  selectedSymbol: string;
  onSelect: (symbol: string) => void;
  compareSymbols: string[];
  colors: Record<string, string>;
  onToggleCompare: (symbol: string) => void;
  ticks: Ticks;
  /** Changes on every refresh so the flash animation replays */
  tickId: number;
}

/**
 * Left rail: search, category chips and every market with its live quote.
 * Click a row to chart it; the dot on the left adds it to the comparison.
 * Keyboard: "/" focuses search, ↑/↓ move the selection, Esc clears the search.
 */
export function Watchlist({
  markets,
  visible,
  loading,
  category,
  onCategory,
  query,
  onQuery,
  selectedSymbol,
  onSelect,
  compareSymbols,
  colors,
  onToggleCompare,
  ticks,
  tickId,
}: WatchlistProps) {
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const capReached = compareSymbols.length >= MAX_COMPARISON_SYMBOLS;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target?.tagName === "INPUT" || target?.tagName === "TEXTAREA";
      if (event.key === "/" && !typing) {
        event.preventDefault();
        searchRef.current?.focus();
        return;
      }
      // Arrow keys work from the page or from the search box, not from other inputs
      if ((event.key === "ArrowDown" || event.key === "ArrowUp") && (!typing || target === searchRef.current)) {
        if (visible.length === 0) return;
        event.preventDefault();
        const index = visible.findIndex((market) => market.symbol === selectedSymbol);
        const step = event.key === "ArrowDown" ? 1 : -1;
        const next = index === -1 ? 0 : Math.min(visible.length - 1, Math.max(0, index + step));
        onSelect(visible[next].symbol);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible, selectedSymbol, onSelect]);

  // Keep the selected row in view when it changes from the keyboard or elsewhere
  useEffect(() => {
    const row = listRef.current?.querySelector<HTMLElement>(`[data-symbol="${CSS.escape(selectedSymbol)}"]`);
    row?.scrollIntoView({ block: "nearest" });
  }, [selectedSymbol]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-col gap-3 border-b border-line p-3">
        <label className="flex items-center gap-2 rounded-lg border border-line bg-canvas px-3 py-2 transition-colors focus-within:border-line-strong">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-ink-faint" aria-hidden>
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            ref={searchRef}
            value={query}
            onChange={(event) => onQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                onQuery("");
                event.currentTarget.blur();
              }
            }}
            placeholder="Search 84 markets"
            aria-label="Search markets"
            className="w-full bg-transparent text-sm text-ink outline-none placeholder:text-ink-faint"
          />
          <kbd className="rounded border border-line px-1.5 text-[10px] text-ink-faint">/</kbd>
        </label>

        {/* Chips scroll sideways rather than wrapping, so the list keeps its height */}
        <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3 [mask-image:linear-gradient(90deg,black_85%,transparent)]" role="tablist" aria-label="Filter markets by category">
          {CATEGORY_FILTERS.map((tab) => {
            const active = tab.value === category && !query;
            const count =
              tab.value === "all" ? markets.length : markets.filter((market) => market.category === tab.value).length;
            return (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  onQuery("");
                  onCategory(tab.value);
                }}
                className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-all duration-200 ${
                  active
                    ? "border-ink/80 bg-ink text-canvas"
                    : "border-line text-ink-soft hover:border-line-strong hover:text-ink"
                }`}
              >
                {tab.label}
                <span className={`ml-1 ${active ? "text-canvas/60" : "text-ink-faint"}`}>{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto py-1">
        {loading && markets.length === 0 &&
          Array.from({ length: 10 }, (_, index) => (
            <div key={index} className="flex items-center justify-between px-4 py-3">
              <div className="flex flex-col gap-1.5">
                <Skeleton className="h-3.5 w-16" />
                <Skeleton className="h-3 w-28" />
              </div>
              <div className="flex flex-col items-end gap-1.5">
                <Skeleton className="h-3.5 w-16" />
                <Skeleton className="h-3 w-10" />
              </div>
            </div>
          ))}

        {!loading && markets.length === 0 && (
          <p className="px-4 py-8 text-center text-sm text-ink-faint">Couldn&apos;t reach the market data. Retrying…</p>
        )}
        {markets.length > 0 && visible.length === 0 && (
          <p className="px-4 py-8 text-center text-sm text-ink-faint">No markets match “{query}”.</p>
        )}

        {visible.map((market) => {
          const selected = market.symbol === selectedSymbol;
          const compared = compareSymbols.includes(market.symbol);
          const disabled = capReached && !compared;
          const change = market.daily_return_pct;
          const tick = ticks[market.symbol];
          return (
            <div
              key={market.symbol}
              data-symbol={market.symbol}
              role="button"
              tabIndex={-1}
              onClick={() => onSelect(market.symbol)}
              className={`group relative flex cursor-pointer items-center gap-3 py-2.5 pl-3 pr-4 transition-colors ${
                selected ? "bg-raised" : "hover:bg-raised/60"
              }`}
            >
              <span
                className={`absolute inset-y-1.5 right-0 w-0.5 rounded-full bg-ink transition-opacity duration-300 ${
                  selected ? "opacity-100" : "opacity-0"
                }`}
              />
              <button
                type="button"
                aria-pressed={compared}
                aria-label={`${compared ? "Remove" : "Add"} ${market.name} ${compared ? "from" : "to"} comparison`}
                title={disabled ? `Comparing up to ${MAX_COMPARISON_SYMBOLS} markets` : compared ? "Remove from compare" : "Add to compare"}
                disabled={disabled}
                onClick={(event) => {
                  event.stopPropagation();
                  onToggleCompare(market.symbol);
                }}
                className="grid h-5 w-5 shrink-0 place-items-center rounded-full transition-transform hover:scale-110 disabled:cursor-not-allowed disabled:opacity-30"
              >
                {compared ? (
                  <span className="h-2.5 w-2.5 rounded-full ring-4 ring-white/5" style={{ backgroundColor: colors[market.symbol] }} />
                ) : (
                  <span className="grid h-4 w-4 place-items-center rounded-full border border-line-strong text-[11px] leading-none text-ink-faint opacity-40 transition-opacity group-hover:opacity-100">
                    +
                  </span>
                )}
              </button>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-[13px] font-medium text-ink">{market.symbol.replace(/^\^/, "")}</span>
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${market.is_open ? "bg-up" : "bg-ink-faint/50"}`}
                    title={market.is_open ? `Open · ${market.session_note}` : `Closed · ${market.session_note}`}
                  />
                </div>
                <div className="truncate text-xs text-ink-faint">{market.name}</div>
              </div>

              <div className="text-right">
                <div
                  key={`${market.symbol}-${tickId}`}
                  className={`rounded px-1 text-[13px] tabular-nums text-ink ${
                    tick === "up" ? "animate-flash-up" : tick === "down" ? "animate-flash-down" : ""
                  }`}
                >
                  {formatLevel(market.last)}
                </div>
                <div
                  className={`text-xs tabular-nums ${
                    change === null ? "text-ink-faint" : change >= 0 ? "text-up" : "text-down"
                  }`}
                >
                  {formatReturn(change)}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
