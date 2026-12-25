"use client";

import { MARKET_POLL_SECONDS } from "@/types/market";
import { formatUpdatedAgo } from "@/lib/format";

interface TopBarProps {
  loading: boolean;
  hasData: boolean;
  secondsSinceUpdate: number;
  secondsUntilRefresh: number;
  onRefresh: () => void;
}

/**
 * Brand, live status and a refresh button whose ring drains until the next auto-refresh
 */
export function TopBar({ loading, hasData, secondsSinceUpdate, secondsUntilRefresh, onRefresh }: TopBarProps) {
  const radius = 9;
  const circumference = 2 * Math.PI * radius;
  const remaining = secondsUntilRefresh / MARKET_POLL_SECONDS;

  return (
    <header className="flex items-center justify-between gap-4 border-b border-line px-4 py-3 sm:px-5">
      <div className="flex items-center gap-3">
        <div className="grid h-8 w-8 place-items-center rounded-lg border border-line-strong bg-raised">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="text-up" aria-hidden>
            <path d="M2 12h4l3-8 4 16 3-8h6" />
          </svg>
        </div>
        <div className="leading-tight">
          <div className="text-sm font-semibold tracking-tight">Market Pulse</div>
          <div className="hidden text-[11px] text-ink-faint sm:block">
            84 global markets · delayed quotes · ML volatility forecasts
          </div>
        </div>
      </div>

      <div className="flex items-center gap-3">
        {hasData && (
          <span className="hidden items-center gap-2 text-[11px] text-ink-faint sm:flex">
            <span className="h-1.5 w-1.5 animate-live rounded-full bg-up" />
            Updated {formatUpdatedAgo(secondsSinceUpdate)}
          </span>
        )}
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          title={`Refresh now (auto in ${secondsUntilRefresh}s)`}
          aria-label="Refresh quotes"
          className="group relative grid h-8 w-8 place-items-center rounded-full border border-line-strong bg-raised transition-colors hover:border-ink-faint disabled:opacity-60"
        >
          <svg width="24" height="24" viewBox="0 0 24 24" className="absolute -rotate-90" aria-hidden>
            <circle
              cx="12"
              cy="12"
              r={radius}
              fill="none"
              stroke="#22c55e"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={circumference * (1 - remaining)}
              className="transition-[stroke-dashoffset] duration-1000 ease-linear"
              opacity={hasData ? 0.9 : 0}
            />
          </svg>
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            className={`text-ink-soft transition-transform duration-500 group-hover:rotate-180 ${loading ? "animate-spin" : ""}`}
            aria-hidden
          >
            <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
            <path d="M21 3v5h-5" />
          </svg>
        </button>
      </div>
    </header>
  );
}
