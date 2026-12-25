"use client";

import type { ReactNode } from "react";

/**
 * A bordered surface used for every section of the terminal layout
 */
export function Panel({
  children,
  className = "",
  delay = 0,
  id,
}: {
  children: ReactNode;
  className?: string;
  id?: string;
  /** Stagger the entrance animation (ms) so panels settle in one after another */
  delay?: number;
}) {
  return (
    <section
      id={id}
      className={`animate-fade-up scroll-mt-4 rounded-2xl border border-line bg-panel ${className}`}
      style={{ animationDelay: `${delay}ms` }}
    >
      {children}
    </section>
  );
}

/**
 * Small uppercase label used above panel content
 */
export function PanelTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-[13px] font-medium text-ink">{children}</h2>
      {aside}
    </div>
  );
}

/**
 * Pill-style segmented control. The active option gets a raised background that
 * eases between options, like the reference terminal's range picker.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  size = "sm",
}: {
  options: { value: T; label: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  size?: "xs" | "sm";
}) {
  const pad = size === "xs" ? "px-2 py-1 text-[11px]" : "px-2.5 py-1 text-xs";
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-line bg-canvas p-0.5"
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.value)}
            className={`rounded-md font-medium transition-all duration-200 ${pad} ${
              active
                ? "bg-raised text-ink shadow-[inset_0_0_0_1px_var(--color-line-strong)]"
                : "text-ink-faint hover:text-ink-soft"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Rounded change badge: green for gains, red for losses
 */
export function ChangePill({ value, className = "" }: { value: number | null; className?: string }) {
  if (value === null) {
    return <span className={`text-ink-faint ${className}`}>—</span>;
  }
  const up = value >= 0;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium tabular-nums ${
        up ? "bg-up/10 text-up" : "bg-down/10 text-down"
      } ${className}`}
    >
      <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden className={up ? "" : "rotate-180"}>
        <path d="M4 1 L7.5 6.5 H0.5 Z" fill="currentColor" />
      </svg>
      {Math.abs(value).toFixed(2)}%
    </span>
  );
}

/**
 * Shimmering placeholder block shown while data loads
 */
export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`skeleton rounded-md ${className}`} />;
}
