import type { Prospect } from "@/types/prospect";

/**
 * Every score on the site (Raw, Pre-Draft, Positional, O.I.S. and DD) is shown
 * on one scale. The sheet caps each of its scores at 100, so the few best
 * players tie there; the true uncapped totals (lib/uncappedScores.ts) run a
 * little higher, with the highest of any score being 105.64 (Amari Cooper's
 * Pre-Draft and O.I.S.). We multiply by 100 / DD_SCORE_CEILING so that no
 * score on the site exceeds 100.
 *
 * It is a fixed constant, not the live maximum: a score only changes when this
 * value (or the model) changes. Raise it if a future prospect's uncapped
 * score exceeds it.
 *
 * The scale is applied once, right after the DD Score model runs on the
 * sheet's own units (see applyScoreScale in googleSheets.ts). Anything that
 * re-runs the model on stored prospects must convert back first
 * (scaleProspectToSheet). Percentile sub-scores are already 0-100 and are
 * never scaled.
 */
export const DD_SCORE_CEILING = 105.64;
export const SCORE_SCALE = 100 / DD_SCORE_CEILING;

export const toDisplayScale = (v: number): number => v * SCORE_SCALE;
export const fromDisplayScale = (v: number): number => v / SCORE_SCALE;

type ScoreField = "rawScore" | "preDraftScore" | "positionalScore" | "opportunityScore";
type UncappedField = "rawScoreUncapped" | "preDraftScoreUncapped" | "positionalScoreUncapped" | "opportunityScoreUncapped";
const PAIRS: [ScoreField, UncappedField][] = [
  ["rawScore", "rawScoreUncapped"],
  ["preDraftScore", "preDraftScoreUncapped"],
  ["positionalScore", "positionalScoreUncapped"],
  ["opportunityScore", "opportunityScoreUncapped"],
];
// Grade breakdown: film = Raw, production = Pre-Draft, measurables = O.I.S., overall = Positional.
const GRADE_PAIRS: [keyof NonNullable<Prospect["grade"]>, ScoreField][] = [
  ["film", "rawScore"],
  ["production", "preDraftScore"],
  ["measurables", "opportunityScore"],
  ["overall", "positionalScore"],
];

/**
 * In place: sheet units -> displayed scale, using each score's true (uncapped)
 * total where the sheet capped it. DD scores are already scaled and untouched.
 * The *Uncapped fields stay in the sheet's units.
 */
export function applyScoreScale(prospects: Prospect[]): void {
  for (const p of prospects) {
    const before: Partial<Record<ScoreField, number>> = {};
    for (const [field, unc] of PAIRS) {
      const capped = p[field];
      const best = p[unc] !== undefined ? Math.max(capped ?? 0, p[unc]!) : capped;
      before[field] = best;
      if (best !== undefined) p[field] = toDisplayScale(best);
    }
    if (p.grade) {
      const g = p.grade as unknown as Record<string, number | undefined>;
      for (const [gradeKey, field] of GRADE_PAIRS) {
        const best = before[field];
        // Only follow the uncapped value when the sheet capped this grade field too.
        if (typeof g[gradeKey] === "number") {
          g[gradeKey] = best !== undefined && (g[gradeKey] as number) >= 99.995 ? toDisplayScale(best) : toDisplayScale(g[gradeKey] as number);
        }
      }
    }
  }
}

/** Returns a clone in the sheet's own units: scores capped at 100 again, with
 *  the true totals carried in the *Uncapped fields (what the DD model expects). */
export function scaleProspectToSheet(p: Prospect): Prospect {
  const clone: Prospect = { ...p, grade: p.grade ? { ...p.grade } : p.grade };
  for (const [field, unc] of PAIRS) {
    const v = clone[field];
    if (typeof v !== "number") continue;
    const sheetValue = fromDisplayScale(v);
    clone[field] = Math.min(100, sheetValue);
    clone[unc] = sheetValue > 100 ? sheetValue : undefined;
  }
  if (clone.grade) {
    const g = clone.grade as unknown as Record<string, number | undefined>;
    for (const k of ["film", "production", "measurables", "overall"]) {
      if (typeof g[k] === "number") g[k] = Math.min(100, fromDisplayScale(g[k] as number));
    }
  }
  return clone;
}
