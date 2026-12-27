import type {
  BacktestResponse,
  ComparisonResponse,
  MarketAccuracyResponse,
  MarketBacktest,
  MarketHistoryResponse,
  MarketSnapshot,
  MarketsResponse,
  Period,
  Perspective,
  VolatilityResponse,
} from "@/types/market";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

async function fetchJson<T>(path: string): Promise<T> {
  const response = await fetch(path, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`API error ${response.status}: ${response.statusText}`);
  }
  return response.json() as Promise<T>;
}
 
/* 
Calls the /api/markets endpoint to get the list of markets
*/
export function getMarkets(): Promise<MarketsResponse> {
  return fetchJson<MarketsResponse>(`${API_BASE}/api/markets`);
}

/* 
Calls the /api/markets/snapshot endpoint to refresh one ticker's current quote
*/
export function getMarketSnapshot(symbol: string): Promise<MarketSnapshot> {
  const params = new URLSearchParams({ symbol });
  return fetchJson<MarketSnapshot>(`${API_BASE}/api/markets/snapshot?${params}`);
}

/* 
Calls the /api/markets/history endpoint to get the history of a market
*/
export function getMarketHistory(symbol: string, period: Period): Promise<MarketHistoryResponse> {
  const params = new URLSearchParams({ symbol, period });
  return fetchJson<MarketHistoryResponse>(`${API_BASE}/api/markets/history?${params}`);
}

/**
 * Calls /api/markets/compare — rebase each series to 100.
 * perspective="base" converts into baseCurrency first; "local" rebases in each native currency.
 */
export function getMarketComparison(
  period: Period,
  baseCurrency: string,
  perspective: Perspective,
  symbols?: string[],
): Promise<ComparisonResponse> {
  const params = new URLSearchParams({
    period,
    base_currency: baseCurrency,
    perspective,
  });
  if (symbols && symbols.length > 0) {
    params.set("symbols", symbols.join(","));
  }
  return fetchJson<ComparisonResponse>(`${API_BASE}/api/markets/compare?${params}`);
}

/**
 * Calls /api/volatility for the precomputed next-week volatility forecasts
 */
export function getVolatility(): Promise<VolatilityResponse> {
  return fetchJson<VolatilityResponse>(`${API_BASE}/api/volatility`);
}

/**
 * Calls /api/volatility/backtest for the walk-forward accuracy results behind the forecasts
 */
export function getBacktest(): Promise<BacktestResponse> {
  return fetchJson<BacktestResponse>(`${API_BASE}/api/volatility/backtest`);
}

/**
 * Calls /api/volatility/market for one market's backtest: realised volatility against its forecasts
 */
export function getMarketBacktest(symbol: string): Promise<MarketBacktest> {
  const params = new URLSearchParams({ symbol });
  return fetchJson<MarketBacktest>(`${API_BASE}/api/volatility/market?${params}`);
}

/**
 * Calls /api/volatility/accuracy for every tested market's headline accuracy
 */
export function getMarketAccuracy(): Promise<MarketAccuracyResponse> {
  return fetchJson<MarketAccuracyResponse>(`${API_BASE}/api/volatility/accuracy`);
}
