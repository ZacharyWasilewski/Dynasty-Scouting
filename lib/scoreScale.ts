import type { Prospect } from "@/types/prospect";
import { belowTierLineSafe } from "@/lib/scoreDisplay";

/**
 * The sheet caps every score at 100, so the very best players tie there even
 * though their true (uncapped) totals run higher (see lib/uncappedScores.ts).
 * Each score stage is rescaled on its own so that its best player reads exactly
 * 100: displayed = sheet value * 100 / that stage's ceiling.
 *
 * Ceilings are fixed constants (the highest true total each stage had when the
 * scale was set), not live maximums, so a score only changes when its ceiling
 * or the model changes. Raise a ceiling if a future prospect exceeds it.
 *
 * The scale is applied once, right after the DD Score model runs on the
 * sheet's own units (applyScoreScale, called from googleSheets.ts). Anything
 * that re-runs the model on stored prospects must convert back first
 * (scaleProspectToSheet). Percentile sub-scores are already 0-100 and are never
 * scaled. Format (QB/TE) point adjustments are scaled with the stage they are
 * applied to.
 */
export type ScaleStage = "raw" | "preDraft" | "opportunity" | "positional" | "dd";

export const STAGE_CEILING: Record<ScaleStage, number> = {
  raw: 105.54, // Amari Cooper, Dez Bryant, Allen Robinson, Jeremiah Smith
  preDraft: 105.64, // Amari Cooper, Jeremiah Smith
  opportunity: 105.64, // Amari Cooper
  positional: 104.23, // Amari Cooper
  dd: 104.12, // Amari Cooper
};
export const DD_SCORE_CEILING = STAGE_CEILING.dd;

export const stageScale = (stage: ScaleStage): number => 100 / STAGE_CEILING[stage];
export const toDisplayScale = (v: number, stage: ScaleStage): number => v * stageScale(stage);
export const fromDisplayScale = (v: number, stage: ScaleStage): number => v / stageScale(stage);

type ScoreField = "rawScore" | "preDraftScore" | "positionalScore" | "opportunityScore";
type UncappedField = "rawScoreUncapped" | "preDraftScoreUncapped" | "positionalScoreUncapped" | "opportunityScoreUncapped";
const PAIRS: [ScoreField, UncappedField, ScaleStage][] = [
  ["rawScore", "rawScoreUncapped", "raw"],
  ["preDraftScore", "preDraftScoreUncapped", "preDraft"],
  ["positionalScore", "positionalScoreUncapped", "positional"],
  ["opportunityScore", "opportunityScoreUncapped", "opportunity"],
];
// Grade breakdown: film = Raw, production = Pre-Draft, measurables = O.I.S., overall = Positional.
const GRADE_PAIRS: [keyof NonNullable<Prospect["grade"]>, ScoreField, ScaleStage][] = [
  ["film", "rawScore", "raw"],
  ["production", "preDraftScore", "preDraft"],
  ["measurables", "opportunityScore", "opportunity"],
  ["overall", "positionalScore", "positional"],
];

/**
 * In place: sheet units -> each stage's displayed scale, using the true
 * (uncapped) total where the sheet capped a score. DD scores are already on
 * their own scale and untouched. The *Uncapped fields stay in the sheet's units.
 */
export function applyScoreScale(prospects: Prospect[]): void {
  for (const p of prospects) {
    const best: Partial<Record<ScoreField, number>> = {};
    for (const [field, unc, stage] of PAIRS) {
      const capped = p[field];
      const value = p[unc] !== undefined ? Math.max(capped ?? 0, p[unc]!) : capped;
      best[field] = value;
      if (value !== undefined) p[field] = belowTierLineSafe(toDisplayScale(value, stage));
    }
    if (p.grade) {
      const g = p.grade as unknown as Record<string, number | undefined>;
      for (const [key, field, stage] of GRADE_PAIRS) {
        if (typeof g[key] !== "number") continue;
        // Follow the uncapped value only when the sheet capped this grade field too.
        const v = best[field] !== undefined && (g[key] as number) >= 99.995 ? best[field]! : (g[key] as number);
        g[key] = belowTierLineSafe(toDisplayScale(v, stage));
      }
    }
  }
}

/** Returns a clone in the sheet's own units: scores capped at 100 again, with
 *  the true totals carried in the *Uncapped fields (what the DD model expects). */
export function scaleProspectToSheet(p: Prospect): Prospect {
  const clone: Prospect = { ...p, grade: p.grade ? { ...p.grade } : p.grade };
  for (const [field, unc, stage] of PAIRS) {
    const v = clone[field];
    if (typeof v !== "number") continue;
    const sheetValue = fromDisplayScale(v, stage);
    clone[field] = Math.min(100, sheetValue);
    clone[unc] = sheetValue > 100 ? sheetValue : undefined;
  }
  if (clone.grade) {
    const g = clone.grade as unknown as Record<string, number | undefined>;
    for (const [key, , stage] of GRADE_PAIRS) {
      if (typeof g[key] === "number") g[key] = Math.min(100, fromDisplayScale(g[key] as number, stage));
    }
  }
  return clone;
}
