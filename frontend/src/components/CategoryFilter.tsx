"use client";

import type { CategoryFilter as CategoryFilterValue, MarketSnapshot } from "@/types/market";
import { CATEGORY_FILTERS } from "@/types/market";

interface CategoryFilterProps {
  value: CategoryFilterValue;
  onChange: (value: CategoryFilterValue) => void;
  /** Full market list, used for per-tab counts */
  markets: MarketSnapshot[];
}

/**
 * Tabs that narrow the market table to one group (indices, sectors, commodities, AI, ...)
 */
export function CategoryFilter({ value, onChange, markets }: CategoryFilterProps) {
  return (
    <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter markets by category">
      {CATEGORY_FILTERS.map((tab) => {
        const isActive = tab.value === value;
        const count =
          tab.value === "all"
            ? markets.length
            : markets.filter((market) => market.category === tab.value).length;
        return (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.value)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              isActive
                ? "bg-sky-500 text-white"
                : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
            }`}
          >
            {tab.label}
            <span className={`ml-1.5 ${isActive ? "text-sky-100" : "text-zinc-500"}`}>{count}</span>
          </button>
        );
      })}
    </div>
  );
}
