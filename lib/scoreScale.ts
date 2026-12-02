import type { Prospect } from "@/types/prospect";

/**
 * Every score on the site (Raw, Pre-Draft, Positional, O.I.S. and DD) is shown
 * on one scale. The sheet itself works on a scale where the best player's
 * uncapped total is just over 100, so we multiply by 100 / DD_SCORE_CEILING.
 *
 * It is a fixed constant, not the live maximum: a score only changes when this
 * value (or the model) changes. Raise it if a future prospect's uncapped
 * Positional Score exceeds it.
 *
 * The scale is applied once, right after the DD Score model runs on the
 * sheet's own units (see applyScoreScale in googleSheets.ts). Anything that
 * re-runs the model on stored prospects must convert back first
 * (scaleProspectToSheet). Percentile sub-scores are already 0-100 and are
 * never scaled.
 */
export const DD_SCORE_CEILING = 104.12;
export const SCORE_SCALE = 100 / DD_SCORE_CEILING;

export const toDisplayScale = (v: number): number => v * SCORE_SCALE;
export const fromDisplayScale = (v: number): number => v / SCORE_SCALE;

const SCALED_NUMERIC_FIELDS = ["rawScore", "preDraftScore", "positionalScore", "opportunityScore"] as const;
const GRADE_FIELDS = ["film", "production", "measurables", "overall"] as const;

function mapScores<T extends Prospect>(p: T, f: (v: number) => number): void {
  const rec = p as unknown as Record<string, unknown>;
  for (const k of SCALED_NUMERIC_FIELDS) {
    if (typeof rec[k] === "number") rec[k] = f(rec[k] as number);
  }
  if (p.grade) {
    const g = p.grade as unknown as Record<string, number | undefined>;
    for (const k of GRADE_FIELDS) {
      if (typeof g[k] === "number") g[k] = f(g[k] as number);
    }
  }
}

/** In place: sheet units -> displayed scale. Does not touch DD scores (already scaled). */
export function applyScoreScale(prospects: Prospect[]): void {
  for (const p of prospects) mapScores(p, toDisplayScale);
}

/** Returns a deep-enough clone of the prospect in the sheet's own units. */
export function scaleProspectToSheet(p: Prospect): Prospect {
  const clone: Prospect = { ...p, grade: p.grade ? { ...p.grade } : p.grade };
  mapScores(clone, fromDisplayScale);
  return clone;
}
