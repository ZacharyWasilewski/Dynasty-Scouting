import type { Prospect } from "@/types/prospect";

/**
 * The prospect objects list pages (Players, class, positions) send to the
 * browser. Their client components never read `subScores` (profile/analytics
 * only), the grade breakdown beyond `grade.overall`, or `mockPercentile`, which
 * together were about a third of each page's payload. Everything else is kept
 * as-is, so filtering, sorting, tiers and ranks are computed exactly as before.
 * Keys are omitted (not set to undefined) because the RSC payload spells out
 * undefined values.
 */
export function listProspect(p: Prospect): Prospect {
  const { subScores, mockPercentile, grade, ...rest } = p;
  if (grade && typeof grade.overall === "number") {
    // Only `overall` is read client-side (as the Positional Score).
    return { ...rest, grade: { overall: grade.overall } as Prospect["grade"] } as Prospect;
  }
  return rest as Prospect;
}

export function listProspects(prospects: Prospect[]): Prospect[] {
  return prospects.map(listProspect);
}
