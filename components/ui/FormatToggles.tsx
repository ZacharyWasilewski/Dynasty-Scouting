"use client";

import { cn } from "@/lib/utils";
import type { LeagueFormat } from "@/lib/ddScore";

const isTep = (f: LeagueFormat) => f === "1QB_TEP" || f === "SUPERFLEX_TEP";
const isSuperflex = (f: LeagueFormat) => f === "SUPERFLEX" || f === "SUPERFLEX_TEP";

/** The 1 QB / Superflex toggle plus the TEP button, matching the Players page controls. */
export function FormatToggles({
  format,
  onChange,
  disabled,
}: {
  format: LeagueFormat;
  onChange: (next: LeagueFormat) => void;
  disabled?: boolean;
}) {
  const segment = "h-full whitespace-nowrap rounded-lg px-2.5 text-[13px] font-semibold transition-colors sm:px-3 disabled:opacity-50";
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="inline-flex h-10 rounded-lg border border-border-strong bg-surface p-0.5" role="group" aria-label="Quarterback format">
        {(["1QB", "SUPERFLEX"] as const).map((value) => {
          const active = value === "SUPERFLEX" ? isSuperflex(format) : !isSuperflex(format);
          return (
            <button
              key={value}
              type="button"
              disabled={disabled}
              aria-pressed={active}
              onClick={() => onChange(isTep(format) ? (value === "SUPERFLEX" ? "SUPERFLEX_TEP" : "1QB_TEP") : value)}
              className={cn(segment, active ? "bg-accent text-white" : "text-ink-secondary hover:text-ink")}
            >
              {value === "1QB" ? "1 QB" : "Superflex"}
            </button>
          );
        })}
      </div>
      <div className="inline-flex h-10 rounded-lg border border-border-strong bg-surface p-0.5">
        <button
          type="button"
          disabled={disabled}
          aria-pressed={isTep(format)}
          onClick={() => onChange(isTep(format) ? (isSuperflex(format) ? "SUPERFLEX" : "1QB") : isSuperflex(format) ? "SUPERFLEX_TEP" : "1QB_TEP")}
          className={cn(segment, "px-3", isTep(format) ? "bg-accent text-white" : "text-ink-secondary hover:text-ink")}
        >
          TEP
        </button>
      </div>
    </div>
  );
}
