"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { getBacktest, getMarketBacktest, getMarketComparison, getMarketHistory, getMarkets, getVolatility } from "@/lib/api";
import { formatTimestamp } from "@/lib/format";
import type {
  BacktestResponse,
  MarketBacktest,
  CategoryFilter as CategoryFilterValue,
  ComparisonResponse,
  ComparisonView,
  MarketHistoryResponse,
  MarketSnapshot,
  Period,
  VolatilityResponse,
} from "@/types/market";
import {
  CATEGORY_FILTERS,
  compareColors,
  DEFAULT_BASE_CURRENCY,
  DEFAULT_CATEGORY_FILTER,
  DEFAULT_COMPARE_SYMBOLS,
  DEFAULT_SYMBOL,
  LOCAL_VIEW,
  MARKET_POLL_SECONDS,
  MAX_COMPARISON_SYMBOLS,
} from "@/types/market";

import { ComparePanel } from "./ComparePanel";
import { MarketBreadth, Sessions, TopMovers, VolatilityOutlook } from "./Insights";
import { MarketDetail } from "./MarketDetail";
import { VolatilityHistory } from "./VolatilityHistory";
import { ModelPerformance } from "./ModelPerformance";
import { Screener } from "./Screener";
import { TopBar } from "./TopBar";
import { Panel } from "./ui";
import { Watchlist, type Ticks } from "./Watchlist";

/**
 * Fetch one market's history; a failed request comes back as a response carrying the error
 */
async function fetchHistory(symbol: string, period: Period): Promise<MarketHistoryResponse> {
  try {
    return await getMarketHistory(symbol, period);
  } catch (error) {
    return {
      symbol,
      name: symbol,
      kind: "index",
      period,
      currency: "",
      points: [],
      fetched_at: new Date().toISOString(),
      error: error instanceof Error ? error.message : "Failed to load history",
    };
  }
}

// Seconds before retrying when the very first snapshot request fails
const FIRST_LOAD_RETRY_SECONDS = 5;

export function Dashboard() {
  const [markets, setMarkets] = useState<MarketSnapshot[]>([]);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [marketsLoading, setMarketsLoading] = useState(true);
  const [marketsError, setMarketsError] = useState<string | null>(null);
  // Forecasts change once a day, so they're fetched once on load and not polled
  const [volatility, setVolatility] = useState<VolatilityResponse | null>(null);
  const [backtest, setBacktest] = useState<BacktestResponse | null>(null);
  // The selected market's own backtest; null response means it wasn't tested
  const [marketBacktest, setMarketBacktest] = useState<{ symbol: string; response: MarketBacktest | null } | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilterValue>(DEFAULT_CATEGORY_FILTER);
  const [query, setQuery] = useState("");
  // Which quotes moved on the last refresh, so their prices can flash green or red
  const [ticks, setTicks] = useState<Ticks>({});
  const [tickId, setTickId] = useState(0);
  const marketsRef = useRef<MarketSnapshot[]>([]);

  const [selectedSymbol, setSelectedSymbol] = useState(DEFAULT_SYMBOL);
  const [period, setPeriod] = useState<Period>("1M");
  const [history, setHistory] = useState<MarketHistoryResponse | null>(null);

  // Comparison chart state (scoped to this section, not a global UI setting)
  const [comparePeriod, setComparePeriod] = useState<Period>("3M");
  // "LOCAL" (FX-free) or a base currency (investor view); default USD
  const [compareView, setCompareView] = useState<ComparisonView>(DEFAULT_BASE_CURRENCY);
  // Markets explicitly ticked for comparison (starts with the core indices)
  const [compareSymbols, setCompareSymbols] = useState<string[]>(DEFAULT_COMPARE_SYMBOLS);
  // The last comparison response, tagged with the request it answers
  const [loadedComparison, setLoadedComparison] = useState<{ key: string; response: ComparisonResponse } | null>(null);

  // Map the single UI selection onto the API's perspective + base currency
  const perspective = compareView === LOCAL_VIEW ? "local" : "base";
  const baseCurrency = compareView === LOCAL_VIEW ? DEFAULT_BASE_CURRENCY : compareView;
  const comparisonKey = `${comparePeriod}|${perspective}|${baseCurrency}|${compareSymbols.join(",")}`;

  /**
   * Toggle a market in/out of the comparison set, capped at MAX_COMPARISON_SYMBOLS
   */
  const toggleCompare = useCallback((symbol: string) => {
    setCompareSymbols((current) => {
      if (current.includes(symbol)) {
        return current.filter((item) => item !== symbol);
      }
      if (current.length >= MAX_COMPARISON_SYMBOLS) {
        return current;
      }
      return [...current, symbol];
    });
  }, []);

  // Auto-refresh UI: countdown to next poll, and seconds since last successful update
  const [secondsUntilRefresh, setSecondsUntilRefresh] = useState(MARKET_POLL_SECONDS);
  const [secondsSinceUpdate, setSecondsSinceUpdate] = useState(0);
  const refreshInFlight = useRef(false);

  /**
   * Reset the auto-refresh countdown after a successful snapshot fetch
   */
  const markQuotesFresh = useCallback(() => {
    setSecondsUntilRefresh(MARKET_POLL_SECONDS);
    setSecondsSinceUpdate(0);
  }, []);

  /**
   * Fetch every market's snapshot. All state updates happen after the request returns,
   * so effects can call this directly; the manual Refresh button sets the spinner itself.
   */
  const loadMarkets = useCallback(
    async () => {
      if (refreshInFlight.current) {
        return;
      }
      refreshInFlight.current = true;

      try {
        const response = await getMarkets();
        const previous = new Map(marketsRef.current.map((market) => [market.symbol, market.last]));
        const moved: Ticks = {};
        for (const market of response.markets) {
          const before = previous.get(market.symbol);
          if (before != null && market.last != null && market.last !== before) {
            moved[market.symbol] = market.last > before ? "up" : "down";
          }
        }
        marketsRef.current = response.markets;
        setTicks(moved);
        setTickId((id) => id + 1);
        setMarkets(response.markets);
        setFetchedAt(response.fetched_at);
        setMarketsError(null);
        markQuotesFresh();
      } catch (error) {
        setMarketsError(error instanceof Error ? error.message : "Failed to load markets");
        // With nothing on screen yet (e.g. the API is mid-redeploy), retry soon; otherwise wait a full cycle
        setSecondsUntilRefresh(marketsRef.current.length === 0 ? FIRST_LOAD_RETRY_SECONDS : MARKET_POLL_SECONDS);
      } finally {
        refreshInFlight.current = false;
        setMarketsLoading(false);
      }
    },
    [markQuotesFresh],
  );

  const refreshNow = useCallback(() => {
    setMarketsLoading(true);
    void loadMarkets();
  }, [loadMarkets]);

  // First load, started from a callback: the lint rule can't see that loadMarkets only sets state after it awaits
  useEffect(() => {
    const id = window.setTimeout(() => void loadMarkets(), 0);
    return () => window.clearTimeout(id);
  }, [loadMarkets]);

  useEffect(() => {
    // Optional feature: if forecasts are unavailable the column just shows dashes
    getVolatility()
      .then(setVolatility)
      .catch(() => setVolatility(null));
    // The backtest only changes when the experiment is re-run, so it's also fetched once
    getBacktest()
      .then(setBacktest)
      .catch(() => setBacktest(null));
  }, []);

  // Load the selected market's history; a response for an older selection is dropped
  useEffect(() => {
    let cancelled = false;
    void fetchHistory(selectedSymbol, period).then((response) => {
      if (!cancelled) {
        setHistory(response);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [selectedSymbol, period]);

  // Load the selected market's volatility backtest; untested markets come back as null
  useEffect(() => {
    let cancelled = false;
    getMarketBacktest(selectedSymbol)
      .then((response) => response as MarketBacktest | null)
      .catch(() => null)
      .then((response) => {
        if (!cancelled) {
          setMarketBacktest({ symbol: selectedSymbol, response });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedSymbol]);

  /**
   * Load the rebase comparison for the ticked markets, selected period, and perspective.
   * "local" rebases each in its own currency; a currency converts via FX first.
   */
  useEffect(() => {
    // Nothing ticked: the panel shows its empty state, so there's nothing to fetch
    if (compareSymbols.length === 0) {
      return;
    }
    let cancelled = false;
    void getMarketComparison(comparePeriod, baseCurrency, perspective, compareSymbols)
      .catch(
        (error): ComparisonResponse => ({
          base_currency: baseCurrency,
          perspective,
          period: comparePeriod,
          series: [],
          fetched_at: new Date().toISOString(),
          error: error instanceof Error ? error.message : "Failed to load comparison",
        }),
      )
      .then((response) => {
        if (!cancelled) {
          setLoadedComparison({ key: comparisonKey, response });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [comparePeriod, baseCurrency, perspective, compareSymbols, comparisonKey]);

  /**
   * Tick once per second: advance "updated X ago" and the refresh countdown.
   * Skip while the tab is hidden so we do not hammer Yahoo in the background.
   */
  useEffect(() => {
    const id = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) {
        return;
      }
      setSecondsSinceUpdate((seconds) => seconds + 1);
      setSecondsUntilRefresh((seconds) => Math.max(0, seconds - 1));
    }, 1000);

    return () => window.clearInterval(id);
  }, []);

  /**
   * When the countdown reaches zero, poll the markets snapshot endpoint again.
   * Also refresh the 1D chart so intraday history stays current.
   */
  useEffect(() => {
    if (secondsUntilRefresh > 0) {
      return;
    }
    if (typeof document !== "undefined" && document.hidden) {
      return;
    }
    if (refreshInFlight.current) {
      return;
    }

    void loadMarkets();
    if (period === "1D") {
      // Keep the intraday chart current, unless the user has moved on while it loaded
      void fetchHistory(selectedSymbol, period).then((response) =>
        setHistory((current) =>
          current?.symbol === response.symbol && current.period === response.period ? response : current,
        ),
      );
    }
  }, [secondsUntilRefresh, loadMarkets, selectedSymbol, period]);

  const historyLoading = history === null || history.symbol !== selectedSymbol || history.period !== period;
  const marketBacktestLoading = marketBacktest?.symbol !== selectedSymbol;
  const comparisonLoading = compareSymbols.length > 0 && loadedComparison?.key !== comparisonKey;
  const comparison = loadedComparison?.response ?? null;

  const selectedMarket = markets.find((market) => market.symbol === selectedSymbol);
  const colors = compareColors(compareSymbols);

  // A search looks across every market; otherwise the category chips narrow the list
  const needle = query.trim().toLowerCase();
  const visibleMarkets = needle
    ? markets.filter(
        (market) => market.symbol.toLowerCase().includes(needle) || market.name.toLowerCase().includes(needle),
      )
    : categoryFilter === "all"
      ? markets
      : markets.filter((market) => market.category === categoryFilter);
  const groupLabel = needle
    ? `Results for “${query.trim()}”`
    : (CATEGORY_FILTERS.find((tab) => tab.value === categoryFilter)?.label ?? "Markets");

  return (
    <div className="flex min-h-screen flex-col">
      <TopBar
        loading={marketsLoading}
        hasData={fetchedAt !== null}
        secondsSinceUpdate={secondsSinceUpdate}
        secondsUntilRefresh={secondsUntilRefresh}
        onRefresh={refreshNow}
      />

      {marketsError && (
        <div className="mx-3 mt-3 rounded-xl border border-down/30 bg-down/5 px-4 py-3 text-sm text-down sm:mx-4">
          {marketsError}
        </div>
      )}

      <div className="mx-auto grid w-full max-w-[1720px] gap-3 p-3 sm:p-4 lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)_320px]">
        {/* Watchlist stays pinned beside the page on wide screens and scrolls on its own */}
        <Panel className="h-[440px] overflow-hidden lg:sticky lg:top-4 lg:row-span-2 lg:h-[calc(100vh-2rem)] lg:self-start">
          <Watchlist
            markets={markets}
            visible={visibleMarkets}
            loading={marketsLoading}
            category={categoryFilter}
            onCategory={setCategoryFilter}
            query={query}
            onQuery={setQuery}
            selectedSymbol={selectedSymbol}
            onSelect={setSelectedSymbol}
            compareSymbols={compareSymbols}
            colors={colors}
            onToggleCompare={toggleCompare}
            ticks={ticks}
            tickId={tickId}
          />
        </Panel>

        <div className="flex min-w-0 flex-col gap-3">
          <MarketDetail
            market={selectedMarket}
            symbol={selectedSymbol}
            history={history}
            historyLoading={historyLoading}
            period={period}
            onPeriod={setPeriod}
            forecast={volatility?.markets[selectedSymbol]}
            compared={compareSymbols.includes(selectedSymbol)}
            compareFull={compareSymbols.length >= MAX_COMPARISON_SYMBOLS}
            onToggleCompare={toggleCompare}
            tick={ticks[selectedSymbol]}
            tickId={tickId}
          />
          {/* Below xl the right column drops under the page, so keep the outlook next to the chart */}
          <div className="xl:hidden">
            <VolatilityOutlook
              market={selectedMarket}
              forecast={volatility?.markets[selectedSymbol]}
              model={volatility?.model}
              horizonDays={volatility?.horizon_days}
            />
          </div>
          <ComparePanel
            symbols={compareSymbols}
            markets={markets}
            colors={colors}
            onRemove={toggleCompare}
            onClear={() => setCompareSymbols([])}
            period={comparePeriod}
            onPeriod={setComparePeriod}
            view={compareView}
            onView={setCompareView}
            comparison={comparison}
            loading={comparisonLoading}
          />
          <Screener
            title={groupLabel}
            markets={visibleMarkets}
            volatility={volatility?.markets ?? {}}
            selectedSymbol={selectedSymbol}
            onSelect={setSelectedSymbol}
          />
          <VolatilityHistory
            symbol={selectedSymbol}
            market={selectedMarket}
            backtest={marketBacktest?.response ?? null}
            loading={marketBacktestLoading}
            forecast={volatility?.markets[selectedSymbol]}
          />
          <ModelPerformance backtest={backtest} />
        </div>

        <aside className="flex min-w-0 flex-col gap-3 lg:col-start-2 xl:col-start-3 xl:row-start-1">
          <div className="hidden xl:block">
            <VolatilityOutlook
              market={selectedMarket}
              forecast={volatility?.markets[selectedSymbol]}
              model={volatility?.model}
              horizonDays={volatility?.horizon_days}
            />
          </div>
          <TopMovers markets={markets} onSelect={setSelectedSymbol} />
          <MarketBreadth
            markets={markets}
            onCategory={(value) => {
              setQuery("");
              setCategoryFilter(value);
            }}
          />
          <Sessions markets={markets} />
        </aside>
      </div>

      <footer className="px-4 pb-6 pt-2 text-center text-[11px] leading-relaxed text-ink-faint">
        Delayed quotes via Yahoo Finance{fetchedAt ? `, last snapshot ${formatTimestamp(fetchedAt)}` : ""}. Auto-refresh
        every {MARKET_POLL_SECONDS}s. Sessions use regular exchange hours without public holidays. Not investment advice.
      </footer>
    </div>
  );
}
