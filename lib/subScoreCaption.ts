import type { Prospect } from "@/types/prospect";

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

/**
 * One short line under a sub-score: a coarse band for how much it counts
 * toward the Prospect Score (Major / Moderate / Minor, never the exact
 * weight) plus the raw value when known.
 */
export function subScoreCaption(prospect: Prospect, label: string, weights: Record<string, number>): string | undefined {
  const subs = (prospect.subScores ?? []).filter((s) => !s.isPending);
  const total = subs.reduce((sum, s) => sum + (weights[s.label] && weights[s.label]! > 0 ? (weights[s.label] as number) : 0), 0);
  const w = weights[label];
  const parts: string[] = [];
  if (total > 0 && w && w > 0) {
    const share = w / total;
    parts.push(share >= 0.2 ? "Major input" : share >= 0.1 ? "Moderate input" : "Minor input");
  }
  const raw = rawValueFor(label, prospect);
  if (raw) parts.push(raw);
  return parts.length ? parts.join(" · ") : undefined;
}
