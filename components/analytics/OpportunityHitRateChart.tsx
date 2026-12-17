"use client";

import { ToggleGroup } from "@/components/ui/ToggleGroup";
import { ScrollFade } from "@/components/ui/ScrollFade";
import { useEffect, useState } from "react";
import type { PositionOpportunityHitRates } from "@/lib/analytics";
import { useAnalyticsPosition, type AnalyticsPosition } from "@/components/analytics/AnalyticsPositionContext";
import { METHODOLOGY_CONTENT } from "@/lib/methodologySlugs";

const BAR_COLOR = "var(--color-accent)"; // accent
const LOW_SAMPLE_COLOR = "var(--color-ink-tertiary)";

const MIN_COLUMN_PX = 112;
const BAR_AREA_HEIGHT = 160;
const PCT_LABEL_RESERVE = 20;
const LABEL_AREA_PX = 40; // taller than TierHitRateChart's, depth-chart labels run longer

const POSITIONS: AnalyticsPosition[] = ["QB", "RB", "WR", "TE"];

export function OpportunityHitRateChart({ data }: { data: PositionOpportunityHitRates[] }) {
  const [mounted, setMounted] = useState(false);
  const { position, setPosition } = useAnalyticsPosition();

  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 40);
    return () => clearTimeout(t);
  }, []);

  const active = data.find((d) => d.position === position);
  const drawable = BAR_AREA_HEIGHT - PCT_LABEL_RESERVE;
  const shown = new Set(active?.options.map((o) => o.label) ?? []);
  const key = (METHODOLOGY_CONTENT[position]?.subscores.Opportunity?.classifications ?? []).filter((c) => shown.has(c.label));

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs leading-relaxed text-ink-tertiary">
          Real hit rate for each Opportunity label
        </p>
        <ToggleGroup ariaLabel="Position" options={POSITIONS.map((pos) => ({ value: pos, label: pos }))} value={position} onChange={setPosition} />
      </div>

      {!active || active.options.length === 0 ? (
        <p className="text-sm text-ink-tertiary">No Opportunity data available for {position} yet.</p>
      ) : (
        <>
                    <ScrollFade label="Hit rate by draft-night opportunity">
            <div
              className="flex items-end gap-1.5 sm:min-w-[var(--mw)] sm:gap-3"
              style={{ height: BAR_AREA_HEIGHT + LABEL_AREA_PX, ["--mw" as string]: `${active.options.length * MIN_COLUMN_PX}px` }}
            >
              {active.options.map((o) => {
                const barPx = mounted ? (o.hitRate / 100) * drawable : 0;
                const color = o.lowSample ? LOW_SAMPLE_COLOR : BAR_COLOR;

                return (
                  <div
                    key={o.label}
                    className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-0.5 sm:w-[112px] sm:flex-none"
                    style={{ opacity: o.lowSample ? 0.6 : 1 }}
                  >
                    <div className="relative w-full" style={{ height: BAR_AREA_HEIGHT }}>
                      <span
                        className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap font-mono text-[11px] font-medium text-ink"
                        style={{ bottom: barPx + 6 }}
                      >
                        {o.hitRate.toFixed(0)}%
                      </span>
                      <div
                        className="absolute bottom-0 left-0 w-full transition-all duration-700 ease-out"
                        style={{ height: barPx, backgroundColor: color }}
                      />
                    </div>
                    <span className="whitespace-nowrap font-mono text-[11px] uppercase tracking-wide text-ink-tertiary">
                      {o.label}
                    </span>
                    <span className="whitespace-nowrap font-mono text-[11px] text-ink-tertiary">
                      n={o.count}{o.lowSample ? " · small" : ""}
                    </span>
                  </div>
                );
              })}
            </div>
          </ScrollFade>

          {/* Key for the label codes, using the same definitions as the Methodology page. */}
          {key.length > 0 && (
            <details className="mt-4">
              <summary className="cursor-pointer text-sm font-medium text-accent">What the labels mean</summary>
              <dl className="mt-2 max-w-xl space-y-1.5 text-xs leading-relaxed text-ink-secondary">
                {key.map((c) => (
                  <div key={c.label}>
                    <dt className="inline font-mono font-semibold text-ink">{c.label}</dt>
                    <dd className="inline"> · {c.description}</dd>
                  </div>
                ))}
              </dl>
            </details>
          )}

          <p className="mt-4 max-w-xl text-xs leading-relaxed text-ink-tertiary">
            Each bar is the real historical hit rate for every{" "}
            {position} who actually carried that exact Opportunity
            label, the same label you see on a player&apos;s profile,
            not a converted score. Labels are set on draft night from the
            team&apos;s roster and contract situation, never from later NFL results. Grayed-out bars have fewer than 4
            resolved players behind them, so a single outcome can swing
            the number a lot; read those as a starting point, not a
            settled result.
          </p>
        </>
      )}
    </div>
  );
}
