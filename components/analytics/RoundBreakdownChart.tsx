"use client";

import { BarChart2 } from "@/components/ui/SiteIcons";

const ROUND_LABELS = ["R1", "R2", "R3", "R4"];

// Heat-map cell colour: one blue, stronger as the value rises relative to
// the highest value in the chart. Text is white or ink, whichever has more
// contrast against the cell as it actually renders (the blue blended over
// the white card). A fixed opacity cut-off left mid-tone cells with white
// text at about 3.6:1.
const HEAT = [26, 51, 130] as const;
const HEAT_RGB = HEAT.join(", ");
const INK_LUMINANCE = 0.0079; // #14161B
function channel(c: number): number {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}
function contrasts(alpha: number): { onWhite: number; onInk: number } {
  const mix = (c: number) => alpha * c + (1 - alpha) * 255;
  const lum = 0.2126 * channel(mix(HEAT[0])) + 0.7152 * channel(mix(HEAT[1])) + 0.0722 * channel(mix(HEAT[2]));
  return { onWhite: 1.05 / (lum + 0.05), onInk: (lum + 0.05) / (INK_LUMINANCE + 0.05) };
}
function heat(val: number | null, max: number): { backgroundColor: string; color: string } {
  if (val === null) return { backgroundColor: "var(--color-border)", color: "var(--color-ink-tertiary)" };
  let a = 0.12 + 0.88 * Math.min(1, Math.max(0, val / max));
  let c = contrasts(a);
  // A narrow band of mid-tone cells reads at about 4.4:1 with either text
  // colour. Those cells are deepened just enough for white text to pass.
  while (Math.max(c.onWhite, c.onInk) < 4.6 && a < 1) {
    a = Math.min(1, a + 0.01);
    c = contrasts(a);
  }
  return { backgroundColor: `rgba(${HEAT_RGB}, ${a.toFixed(3)})`, color: c.onWhite >= c.onInk ? "#ffffff" : "var(--color-ink)" };
}

export interface RoundGroup {
  label: string; // class year
  rounds: (number | null)[]; // exactly 4 values, one per round
}

export function RoundBreakdownChart({
  data,
  valueSuffix = "",
  emptyMessage = "No data yet.",
  averageLabel,
}: {
  data: RoundGroup[];
  valueSuffix?: string;
  emptyMessage?: string;
  /** When set, adds an average row (phones) / column (larger screens):
   *  the plain mean of each round across the classes shown, each class
   *  counted once. Classes with no value for a round are skipped. */
  averageLabel?: string;
  /** Kept so existing callers still type-check; the heat map sizes itself. */
  height?: number;
}) {
  const max = Math.max(1, ...data.flatMap((c) => c.rounds.map((v) => v ?? 0)));
  const hasData = data.some((c) => c.rounds.some((v) => v !== null));
  const fmt = (v: number | null) => (v === null ? "–" : `${v.toFixed(1)}${valueSuffix}`);
  const averages: (number | null)[] | null =
    averageLabel && hasData
      ? ROUND_LABELS.map((_, ri) => {
          const vals = data.map((c) => c.rounds[ri]).filter((v): v is number => v !== null && v !== undefined);
          return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
        })
      : null;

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
        {averages && (
          <div className="mt-2 grid grid-cols-[3.5rem_repeat(4,minmax(0,1fr))] gap-1 border-t border-border pt-2">
            <span className="flex items-center font-mono text-[11px] font-semibold uppercase tracking-wide text-ink">{averageLabel}</span>
            {averages.map((val, ri) => (
              <span key={ri} className="flex h-8 items-center justify-center font-mono text-[11px] font-semibold" style={heat(val, max)}>
                {fmt(val)}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Larger screens: classes across, rounds down, every class visible at once. */}
      <div className="hidden sm:block">
        <div
          className="grid gap-1"
          style={{
            gridTemplateColumns: `3rem repeat(${Math.max(1, data.length)}, minmax(0, 1fr))${averages ? " minmax(0, 1.15fr)" : ""}`,
          }}
        >
          <span />
          {data.map((c) => (
            <span key={c.label} className="text-center font-mono text-[11px] uppercase tracking-wide text-ink-tertiary">{c.label}</span>
          ))}
          {averages && (
            <span className="ml-1.5 text-center font-mono text-[11px] font-semibold uppercase tracking-wide text-ink">{averageLabel}</span>
          )}
          {ROUND_LABELS.map((r, ri) => (
            <div key={r} className="contents">
              <span className="flex items-center font-mono text-[11px] uppercase tracking-wide text-ink-tertiary">{r}</span>
              {data.map((c) => (
                <span key={c.label} className="flex h-9 items-center justify-center font-mono text-[11px] font-medium lg:text-[11px]" style={heat(c.rounds[ri] ?? null, max)}>
                  {fmt(c.rounds[ri] ?? null)}
                </span>
              ))}
              {averages && (
                <span className="ml-1.5 flex h-9 items-center justify-center font-mono text-[11px] font-semibold" style={heat(averages[ri] ?? null, max)}>
                  {fmt(averages[ri] ?? null)}
                </span>
              )}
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
