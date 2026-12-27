export type Period = "1D" | "1W" | "1M" | "3M" | "6M" | "YTD" | "1Y" | "5Y" | "MAX";

/** Indexes are quoted as levels; stocks, ETFs and futures are quoted as prices */
export type AssetKind = "index" | "stock" | "etf" | "future";

/** Dashboard group used by the category filter */
export type Category = "index" | "sector" | "cross_asset" | "commodity" | "ai" | "robotics" | "stock";

/** Filter value: one category, or every ticker */
export type CategoryFilter = Category | "all";

/** Filter tabs in display order: All first, then the backend's instrument order */
export const CATEGORY_FILTERS: { value: CategoryFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "index", label: "Indices" },
  { value: "sector", label: "Sectors" },
  { value: "cross_asset", label: "Cross-asset" },
  { value: "commodity", label: "Commodities" },
  { value: "ai", label: "AI" },
  { value: "robotics", label: "Robotics" },
  { value: "stock", label: "Stocks" },
];

/** Category shown on first load, so the table opens on the core indices */
export const DEFAULT_CATEGORY_FILTER: CategoryFilter = "index";

/**
 * A type for the market snapshot
 * This is used to store the market snapshot for the markets response
 * A market snapshot is a single ticker at a given time
 */
export interface MarketSnapshot {
  symbol: string;
  name: string;
  region: string;
  currency: string;
  timezone: string;
  kind: AssetKind;
  category: Category;
  /** Current delayed quote: index level or stock price */
  last: number | null;
  /** Session open */
  open: number | null;
  /** Last completed session close */
  close: number | null;
  daily_return_pct: number | null;
  /** True during regular weekday cash-session hours */
  is_open: boolean;
  /** e.g. "Closes 16:00" or "Opens Fri 09:30" */
  session_note: string;
  updated_at: string | null;
  error: string | null;
}

/**
 * A type for the markets response
 * This is used to store the markets response
 * A markets response is a list of market snapshots
 */
export interface MarketsResponse {
  markets: MarketSnapshot[];
  fetched_at: string;
}

/**
 * A type for the price point
 * This is used to store the price point for the market history response
 * A price point is a single price at a given time
 */
export interface PricePoint {
  timestamp: string;
  close: number;
}

/**
 * A type for the market history response
 * This is used to store the market history response
 * A market history response is a list of price points
 */
export interface MarketHistoryResponse {
  symbol: string;
  name: string;
  kind: AssetKind;
  period: Period;
  currency: string;
  points: PricePoint[];
  fetched_at: string;
  error: string | null;
}

export const PERIODS: Period[] = ["1D", "1W", "1M", "3M", "6M", "YTD", "1Y", "5Y", "MAX"];

/** The comparison chart supports every range; 1D and 1W use intraday bars */
export const COMPARISON_PERIODS: Period[] = PERIODS;

export const DEFAULT_SYMBOL = "^GSPC";

/** Default investor base currency for the comparison chart (feature-scoped, not global UI) */
export const DEFAULT_BASE_CURRENCY = "USD";

export const BASE_CURRENCIES = ["USD", "AUD", "EUR", "GBP", "JPY", "HKD"] as const;
export type BaseCurrency = (typeof BASE_CURRENCIES)[number];

/**
 * Return perspective for the comparison chart:
 * - "local": each asset rebased in its own currency (no FX)
 * - "base": convert into a base currency first, then rebase (price move + FX move)
 */
export type Perspective = "local" | "base";

/**
 * A single comparison-chart selection value: either the FX-free "LOCAL" view
 * or one investor base currency. Mapped to {perspective, base_currency} for the API.
 */
export const LOCAL_VIEW = "LOCAL" as const;
export type ComparisonView = typeof LOCAL_VIEW | BaseCurrency;

/** Compare set is capped so the multi-line chart stays readable (mirrors the backend) */
export const MAX_COMPARISON_SYMBOLS = 6;

/** Core indices pre-selected for comparison on first load */
export const DEFAULT_COMPARE_SYMBOLS = ["^GSPC", "^IXIC", "^AXJO", "^HSI", "^N225"];

/** Fallback palette for any symbol without a fixed color */
const FALLBACK_COLORS = ["#38bdf8", "#34d399", "#fbbf24", "#f472b6", "#a78bfa", "#fb7185"];

/** Stable per-symbol colors so a market keeps its color across table, tray, and chart */
export const SYMBOL_COLORS: Record<string, string> = {
  "^GSPC": "#38bdf8",
  "^IXIC": "#34d399",
  "^AXJO": "#fbbf24",
  "^HSI": "#f472b6",
  "^N225": "#a78bfa",
  MSFT: "#fb7185",
};

/**
 * Resolve a stable chart color for a symbol, falling back to a rotating palette
 */
export function colorForSymbol(symbol: string, fallbackIndex = 0): string {
  return SYMBOL_COLORS[symbol] ?? FALLBACK_COLORS[fallbackIndex % FALLBACK_COLORS.length];
}

/**
 * Colors for a compare set: fixed colors first, then unused palette colors in order,
 * so two compared markets never share a color and each keeps it across the UI
 */
export function compareColors(symbols: string[]): Record<string, string> {
  const colors: Record<string, string> = {};
  const used = new Set<string>();
  for (const symbol of symbols) {
    if (SYMBOL_COLORS[symbol]) {
      colors[symbol] = SYMBOL_COLORS[symbol];
      used.add(SYMBOL_COLORS[symbol]);
    }
  }
  const free = FALLBACK_COLORS.filter((color) => !used.has(color));
  let next = 0;
  for (const symbol of symbols) {
    if (!colors[symbol]) {
      colors[symbol] = free[next % free.length] ?? FALLBACK_COLORS[0];
      next += 1;
    }
  }
  return colors;
}

/**
 * One rebased point on the multi-asset comparison chart
 */
export interface ComparisonPoint {
  timestamp: string;
  rebased: number;
}

/**
 * One asset in a base-currency comparison response
 */
export interface ComparisonSeries {
  symbol: string;
  name: string;
  kind: AssetKind;
  native_currency: string;
  /** Window return in native currency (no FX) */
  local_return_pct: number | null;
  /** Window return after FX into the selected base currency */
  base_return_pct: number | null;
  points: ComparisonPoint[];
  error: string | null;
}

/**
 * Multi-asset comparison: rebase each series to 100.
 * perspective="base" converts into base_currency first; "local" rebases in each native currency.
 */
export interface ComparisonResponse {
  base_currency: string;
  perspective: Perspective;
  period: Period;
  series: ComparisonSeries[];
  fetched_at: string;
  error: string | null;
}

/** Auto-refresh interval for snapshot polling (75s sits in the 60–90s range) */
export const MARKET_POLL_MS = 75_000;

/** Seconds between automatic snapshot refreshes */
export const MARKET_POLL_SECONDS = MARKET_POLL_MS / 1000;

/**
 * Next-week volatility forecast for one ticker (annualised decimals, 0.18 = 18%).
 * Produced offline by the research pipeline; see research/README.md.
 */
export interface VolatilityForecast {
  as_of: string;
  realised_vol_1w: number;
  realised_vol_1m: number;
  forecast_vol_1w: number;
}

export interface VolatilityResponse {
  generated_at: string;
  model: string;
  horizon_days: number;
  markets: Record<string, VolatilityForecast>;
}

/** One model's out-of-sample scores in the walk-forward backtest */
export interface BacktestModel {
  name: string;
  qlike: number;
  vs_benchmark_pct: number;
  rmse_vol_pts: number;
  dm_p: number | null;
  years_beating_benchmark: number;
}

export interface BacktestYear {
  year: number;
  qlike: Record<string, number>;
  improvement_pct: number;
}

/** Forecast vs realised volatility on one day: annualised % keyed by series ("actual", "HAR", "Ridge") */
export type BacktestPoint = { date: string } & Record<string, number | string>;

/**
 * How accurate the volatility forecasts have been (S&P 500 walk-forward experiment).
 * Exported offline by the research pipeline; see research/README.md.
 */
export interface BacktestResponse {
  generated_at: string;
  symbol: string;
  name: string;
  live_model: string;
  benchmark: string;
  horizon_days: number;
  test_start: string;
  test_end: string;
  forecasts: number;
  headline: {
    improvement_pct: number;
    years_beating_benchmark: number;
    years: number;
    median_abs_error_pts: number;
    dm_p: number | null;
  };
  models: BacktestModel[];
  yearly: BacktestYear[];
  crash: BacktestPoint[];
  recent: BacktestPoint[];
}

/** Headline accuracy of the live model against its benchmark on one market */
export interface BacktestHeadline {
  improvement_pct: number;
  years_beating_benchmark: number;
  years: number;
  median_abs_error_pts: number;
  dm_p: number | null;
}

/**
 * One market's own walk-forward backtest. rows are [date, actual, benchmark, live model]
 * in annualised %, in the order given by columns.
 */
export interface MarketBacktest {
  symbol: string;
  name: string;
  live_model: string;
  benchmark: string;
  horizon_days: number;
  test_start: string;
  test_end: string;
  forecasts: number;
  headline: BacktestHeadline;
  columns: string[];
  rows: (string | number)[][];
}

/** Every tested market's headline accuracy, best improvement first */
export interface MarketAccuracyResponse {
  generated_at: string;
  live_model: string;
  benchmark: string;
  min_train_years: number;
  markets: { symbol: string; name: string; test_start: string; headline: BacktestHeadline }[];
}
