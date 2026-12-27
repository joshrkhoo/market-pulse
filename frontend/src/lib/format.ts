import type { AssetKind, Period } from "@/types/market";

/**
 * A function to format a numeric quote
 * Indexes are displayed as levels; stocks are displayed as prices
 */
export function formatLevel(value: number | null): string {
  if (value === null) return "—";
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

/**
 * A function to format the return
 * This is used to format the return for the market snapshot
 * A return is the daily return percentage vs the prior trading close
 */
export function formatReturn(value: number | null): string {
  if (value === null) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}

/**
 * A function to format the timestamp
 * This is used to format the timestamp for the market snapshot
 * A timestamp is the date and time of the market snapshot
 */
export function formatTimestamp(value: string | null): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(value));
}

/**
 * A function to format the return color
 * This is used to format the return color for the market snapshot
 * A return color is the color of the return for the market snapshot
 */
export function returnColor(value: number | null): string {
  if (value === null) return "text-zinc-400";
  if (value > 0) return "text-emerald-400";
  if (value < 0) return "text-rose-400";
  return "text-zinc-300";
}

/**
 * Format a chart timestamp for the x-axis.
 * Intraday ranges show times; longer ranges include the year so labels stay meaningful.
 */
export function formatAxisDate(value: string, period: Period): string {
  const date = new Date(value);
  if (period === "1D") {
    return date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
  }
  if (period === "1W" || period === "1M") {
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "2-digit" });
  }
  // Within a year, month labels alone would repeat; show the day too
  if (period === "3M" || period === "6M" || period === "YTD") {
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }
  // 1Y and longer: month + year so decades of history stay readable
  return date.toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

/**
 * Format a chart timestamp for the tooltip (more detail than the axis).
 * Intraday ranges include the time of day.
 */
export function formatTooltipDate(value: string, period: Period): string {
  const date = new Date(value);
  const day: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" };
  if (period === "1D" || period === "1W") {
    return date.toLocaleString("en-US", { ...day, hour: "2-digit", minute: "2-digit" });
  }
  return date.toLocaleDateString("en-US", day);
}

/**
 * Indexes are quoted as a level; stocks, ETFs and futures are quoted as a price
 */
export function quoteNoun(kind: AssetKind): "Level" | "Price" {
  return kind === "index" ? "Level" : "Price";
}

/**
 * Format how long ago quotes were last updated, e.g. "just now", "12s ago", "2m ago"
 */
export function formatUpdatedAgo(secondsAgo: number): string {
  if (secondsAgo < 10) return "just now";
  if (secondsAgo < 60) return `${secondsAgo}s ago`;
  const minutes = Math.floor(secondsAgo / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ago`;
}

/**
 * Format an annualised volatility decimal as a percentage, e.g. 0.183 -> "18.3%"
 */
export function formatVol(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return `${(value * 100).toFixed(1)}%`;
}

/**
 * Format a calendar date ("2026-12-24") as a short day, e.g. "Dec 24".
 * Uses UTC so the day doesn't shift in western time zones.
 */
export function formatDay(value: string): string {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
}
