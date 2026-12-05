import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The one segmented control used for league-format style choices
 * (1 QB / Superflex, Standard / Weighted, TEP, mock-draft setup, ...).
 * Spec: 40px tall, 8px container radius, 6px segment radius, mono 10px
 * (11px from sm up) with wide tracking, accent fill when active.
 */
const CONTAINER = "inline-flex h-10 shrink-0 rounded-lg border border-border-strong bg-surface p-0.5";
const SEGMENT = "h-full whitespace-nowrap rounded-lg px-2.5 font-mono text-[11px] font-semibold uppercase tracking-widest2 transition-colors duration-150 sm:px-3 sm:text-[11px]";
const ON = "bg-accent text-white";
const OFF = "text-ink-secondary hover:text-ink";

export function ToggleGroup<T extends string | number>({
  options,
  value,
  onChange,
  ariaLabel,
  fullWidth = false,
  className,
}: {
  options: readonly { value: T; label: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  /** true: always stretch; "mobile": stretch below sm, content width from sm up. */
  fullWidth?: boolean | "mobile";
  className?: string;
}) {
  return (
    <div className={cn(CONTAINER, fullWidth === true && "flex w-full", fullWidth === "mobile" && "flex w-full sm:inline-flex sm:w-auto", className)} role="group" aria-label={ariaLabel}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={String(option.value)}
            type="button"
            onClick={() => onChange(option.value)}
            aria-pressed={active}
            className={cn(SEGMENT, fullWidth === true && "flex-1", fullWidth === "mobile" && "flex-1 sm:flex-none", active ? ON : OFF)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** A single on/off button (for example TEP) in the same container as ToggleGroup. */
export function ToggleButton({
  pressed,
  onClick,
  children,
  className,
}: {
  pressed: boolean;
  onClick: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn(CONTAINER, className)}>
      <button type="button" onClick={onClick} aria-pressed={pressed} className={cn(SEGMENT, "px-3", pressed ? ON : OFF)}>
        {children}
      </button>
    </div>
  );
}
