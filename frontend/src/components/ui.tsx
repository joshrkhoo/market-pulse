"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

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

/**
 * Hover/focus bubble. Rendered in a portal with fixed positioning so scrolling tables
 * and panels can't clip it; opens above the trigger, or below when there's no room.
 */
export function Tip({ content, children, className = "" }: { content: ReactNode; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [anchor, setAnchor] = useState<{ x: number; top: number; bottom: number } | null>(null);

  const open = () => {
    const rect = ref.current?.getBoundingClientRect();
    if (rect) setAnchor({ x: rect.left + rect.width / 2, top: rect.top, bottom: rect.bottom });
  };
  const close = () => setAnchor(null);

  useEffect(() => {
    if (!anchor) return;
    window.addEventListener("scroll", close, true);
    return () => window.removeEventListener("scroll", close, true);
  }, [anchor]);

  const below = anchor !== null && anchor.top < 120;
  // Keep the bubble's centre far enough from the edges that its max width fits on screen
  const x = anchor ? Math.min(Math.max(anchor.x, 136), window.innerWidth - 136) : 0;

  return (
    <span
      ref={ref}
      onMouseEnter={open}
      onMouseLeave={close}
      onFocus={open}
      onBlur={close}
      className={className}
    >
      {children}
      {anchor &&
        createPortal(
          <span
            role="tooltip"
            style={{ left: x, top: below ? anchor.bottom + 8 : anchor.top - 8 }}
            className={`pointer-events-none fixed z-50 w-max max-w-[256px] -translate-x-1/2 ${below ? "" : "-translate-y-full"}`}
          >
            <span className="block animate-[fade-up_0.18s_ease-out] rounded-2xl border border-line-strong bg-raised/95 px-3.5 py-2.5 text-xs leading-relaxed text-ink-soft shadow-[0_12px_32px_-8px_rgb(0_0_0/0.7)] backdrop-blur">
              {content}
            </span>
          </span>,
          document.body,
        )}
    </span>
  );
}
