"use client";

import { BarChart2 } from "@/components/ui/SiteIcons";

const ROUND_LABELS = ["R1", "R2", "R3", "R4"];

// Heat-map cell colour: one blue, stronger as the value rises relative to
// the highest value in the chart. Text flips to white once the cell is dark.
const HEAT_RGB = "26, 51, 130";
function heat(val: number | null, max: number): { backgroundColor: string; color: string } {
  if (val === null) return { backgroundColor: "var(--color-border)", color: "var(--color-ink-tertiary)" };
  const a = 0.12 + 0.88 * Math.min(1, Math.max(0, val / max));
  return { backgroundColor: `rgba(${HEAT_RGB}, ${a.toFixed(3)})`, color: a > 0.5 ? "#ffffff" : "var(--color-ink)" };
}

export interface RoundGroup {
  label: string; // class year
  rounds: (number | null)[]; // exactly 4 values, one per round
}

export function RoundBreakdownChart({
  data,
  valueSuffix = "",
  emptyMessage = "No data yet.",
}: {
  data: RoundGroup[];
  valueSuffix?: string;
  emptyMessage?: string;
  /** Kept so existing callers still type-check; the heat map sizes itself. */
  height?: number;
}) {
  const max = Math.max(1, ...data.flatMap((c) => c.rounds.map((v) => v ?? 0)));
  const hasData = data.some((c) => c.rounds.some((v) => v !== null));
  const fmt = (v: number | null) => (v === null ? "–" : `${v.toFixed(1)}${valueSuffix}`);

  return (
    <div>
      {!hasData && (
        <div className="mb-4 flex items-center gap-2 text-ink-tertiary">
          <BarChart2 className="h-4 w-4" strokeWidth={1.5} />
          <p className="text-xs">{emptyMessage}</p>
        </div>
      )}

      {/* Phones: one row per class, four round columns, no sideways scrolling. */}
      <div className="sm:hidden">
        <div className="grid grid-cols-[3.5rem_repeat(4,minmax(0,1fr))] gap-1">
          <span />
          {ROUND_LABELS.map((r) => (
            <span key={r} className="text-center font-mono text-[11px] uppercase tracking-wide text-ink-tertiary">{r}</span>
          ))}
          {data.map((c) => (
            <div key={c.label} className="contents">
              <span className="flex items-center font-mono text-[11px] text-ink-tertiary">{c.label}</span>
              {c.rounds.map((val, ri) => (
                <span key={ri} className="flex h-8 items-center justify-center font-mono text-[11px] font-medium" style={heat(val, max)}>
                  {fmt(val)}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* Larger screens: classes across, rounds down, every class visible at once. */}
      <div className="hidden sm:block">
        <div
          className="grid gap-1"
          style={{ gridTemplateColumns: `3rem repeat(${Math.max(1, data.length)}, minmax(0, 1fr))` }}
        >
          <span />
          {data.map((c) => (
            <span key={c.label} className="text-center font-mono text-[11px] uppercase tracking-wide text-ink-tertiary">{c.label}</span>
          ))}
          {ROUND_LABELS.map((r, ri) => (
            <div key={r} className="contents">
              <span className="flex items-center font-mono text-[11px] uppercase tracking-wide text-ink-tertiary">{r}</span>
              {data.map((c) => (
                <span key={c.label} className="flex h-9 items-center justify-center font-mono text-[11px] font-medium lg:text-[11px]" style={heat(c.rounds[ri] ?? null, max)}>
                  {fmt(c.rounds[ri] ?? null)}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      <div className="mt-5 flex items-center gap-2 font-mono text-[11px] text-ink-tertiary">
        <span>Lower</span>
        <span className="h-2 w-24" style={{ background: `linear-gradient(to right, rgba(${HEAT_RGB}, 0.12), rgba(${HEAT_RGB}, 1))` }} />
        <span>Higher</span>
      </div>
    </div>
  );
}
