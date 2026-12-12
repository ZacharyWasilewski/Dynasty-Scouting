import { getDDScore, type LeagueFormat } from "@/lib/ddScore";
import { applyFormatAdjustment } from "@/lib/formatAdjustment";
import type { Prospect } from "@/types/prospect";

/** The score a profile ranks a prospect by in a given format (DD Score once
 *  drafted, else Pre-Draft Score, or Raw Score for the 2028 class).
 *  -Infinity when the prospect has no score yet. Shared by the profile's
 *  class/position ranks and the class page's "scored" count so the two agree. */
export function scoreForFormat(prospect: Prospect, format: LeagueFormat): number {
  if (prospect.hasDraftData === true) return getDDScore(prospect, format) ?? -Infinity;

  // Future/developmental classes do not have a Pre-Draft Score yet. The
  // profile intentionally uses Raw Score for those classes (currently 2028),
  // so class/position ranks must use that exact same format-adjusted score.
  const baseScore = prospect.draftClass === "2028" ? prospect.rawScore : prospect.preDraftScore;
  return applyFormatAdjustment(baseScore, prospect.position, format, prospect.draftClass === "2028" ? "raw" : "preDraft") ?? -Infinity;
}

/** Prospects in a pool that have a score (the profile's "of N scored"). */
export function countScored(pool: Prospect[], format: LeagueFormat): number {
  return pool.filter((p) => Number.isFinite(scoreForFormat(p, format))).length;
}
