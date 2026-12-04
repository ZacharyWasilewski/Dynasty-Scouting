import type { Prospect, SubScore } from "@/types/prospect";
import { qualitativeLabelForPercentile } from "@/lib/tiers";

function ordinal(n: number) {
  const v = Math.round(n);
  const mod = v % 100;
  const suffix = mod >= 11 && mod <= 13 ? "th" : v % 10 === 1 ? "st" : v % 10 === 2 ? "nd" : v % 10 === 3 ? "rd" : "th";
  return `${v}${suffix}`;
}

function inchesLabel(inches: number) {
  return `${Math.floor(inches / 12)}'${Math.round(inches % 12)}"`;
}

/** The raw number behind a sub-score, only where the profile already holds it. */
function rawValueFor(label: string, p: Prospect): string | undefined {
  const l = label.toLowerCase();
  if (l === "age" && p.age !== undefined) return `${p.age.toFixed(1)} yrs at draft`;
  if (l === "speed" && p.measurables?.fortyYardDash) return `${p.measurables.fortyYardDash.toFixed(2)}s 40-yard`;
  if (l === "size") {
    const h = p.heightIn ?? p.measurables?.heightInches;
    const w = p.weightLbs ?? p.measurables?.weightLbs;
    if (h && w) return `${inchesLabel(h)}, ${Math.round(w)} lb`;
  }
  return undefined;
}

function isMarketOrLandingSpot(label: string) {
  return label === "Draft Capital" || label === "Opportunity";
}

/**
 * "Why this score": each input's percentile against same-position history,
 * how much of the Prospect Score that input is worth (its weight from the
 * sheet's Weight Scales tab, as a share of all inputs shown), and the raw
 * number where the profile has it.
 */
export function ScoreBreakdown({ prospect, weights }: { prospect: Prospect; weights: Record<string, number> }) {
  const subs = (prospect.subScores ?? []).filter((s) => !s.isPending);
  if (subs.length === 0) return null;

  const weighted = subs.filter((s) => typeof weights[s.label] === "number" && weights[s.label]! > 0);
  const totalWeight = weighted.reduce((sum, s) => sum + (weights[s.label] as number), 0);
  const share = (s: SubScore) => (totalWeight > 0 && weights[s.label] ? Math.round(((weights[s.label] as number) / totalWeight) * 100) : undefined);

  return (
    <div className="border-t border-border px-4 py-4 sm:px-5 lg:px-6">
      <p className="text-xs font-semibold text-ink-secondary sm:text-[10px]">Why this score</p>
      <p className="mt-1 text-xs leading-relaxed text-ink-tertiary">
        Each input is compared with every {prospect.position} in the database. &ldquo;Weight&rdquo; is how much that input counts toward the Prospect Score.
      </p>
      <div className="mt-3 divide-y divide-border">
        {subs.map((s) => {
          const raw = rawValueFor(s.label, prospect);
          const w = share(s);
          return (
            <div key={s.label} className="py-2.5">
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-sm font-medium text-ink">{s.label}</p>
                <p className="shrink-0 font-mono text-xs tabular-nums text-ink-secondary">
                  {s.value !== undefined ? `${ordinal(s.value)} pct · ${qualitativeLabelForPercentile(s.value)}` : (s.text ?? "—")}
                </p>
              </div>
              {s.value !== undefined && (
                <div className="mt-1.5 h-1.5 bg-border" aria-hidden="true">
                  <div className="h-full bg-accent" style={{ width: `${Math.max(2, Math.min(100, s.value))}%` }} />
                </div>
              )}
              <p className="mt-1 text-[11px] text-ink-tertiary">
                {w !== undefined ? `Weight ${w}% of score` : "Weight not published"}
                {raw ? ` · ${raw}` : ""}
                {isMarketOrLandingSpot(s.label) ? (s.label === "Draft Capital" ? " · actual NFL draft slot" : " · landing spot on draft night") : ""}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
