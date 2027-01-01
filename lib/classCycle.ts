import type { Prospect } from "@/types/prospect";

/**
 * Class-cycle helpers deliberately derive their answers from the live prospect
 * snapshot instead of a hardcoded calendar year. The sheet is the authority:
 * adding the next devy class automatically advances every consumer of these
 * helpers without requiring a deployment-time year change.
 */
/** Earliest draft class tracked on the site (classes 2010+ are in the sheet). */
export const MIN_TRACKED_CLASS_YEAR = 2010;

export function getTrackedClassYears(prospects: Prospect[], minYear = MIN_TRACKED_CLASS_YEAR): string[] {
  return [...new Set(
    prospects
      .map((p) => p.draftClass)
      .filter((year): year is string => Boolean(year) && Number.isFinite(Number(year)) && Number(year) >= minYear)
  )].sort((a, b) => Number(a) - Number(b));
}

/**
 * The primary in-progress scouting cycle.
 *
 * The homepage spotlights the class whose draft is next, and only rolls
 * forward to the following class once the college season starts. From
 * January through August the current year's class stays in the spotlight
 * (its draft is still ahead in April); from September on, the next class
 * takes over. For example, the 2027 class is spotlighted from September
 * 2026 through August 2027, and the 2028 class from September 2027. This is
 * still fully data-driven: if the target class is not in the sheet yet, we
 * fall back to the nearest undrafted class rather than inventing a year.
 */
export const CYCLE_ROLLOVER_MONTH = 8; // September (0-based)

export function getActiveClassYear(prospects: Prospect[], now: Date = new Date()): string | undefined {
  const currentYear = now.getFullYear();
  const targetYear = now.getMonth() >= CYCLE_ROLLOVER_MONTH ? currentYear + 1 : currentYear;
  const undraftedYears = getTrackedClassYears(prospects)
    .filter((year) => prospects.some((p) => p.draftClass === year && p.hasDraftData !== true));

  const targetCycle = undraftedYears.find((year) => Number(year) === targetYear);
  if (targetCycle) return targetCycle;

  const nextCycle = undraftedYears.find((year) => Number(year) > currentYear);
  if (nextCycle) return nextCycle;

  const currentCycle = undraftedYears.find((year) => Number(year) === currentYear);
  if (currentCycle) return currentCycle;

  // Defensive fallback for datasets whose calendar and draft flags are in an
  // unusual transition state. Never invent a year that is not in the sheet.
  return undraftedYears[0];
}

/** All live, undrafted class years, closest cycle first. */
export function getUpcomingClassYears(prospects: Prospect[]): string[] {
  const currentYear = new Date().getFullYear();
  const allUndrafted = getTrackedClassYears(prospects)
    .filter((year) => prospects.some((p) => p.draftClass === year && p.hasDraftData !== true));
  const currentOrFuture = allUndrafted.filter((year) => Number(year) >= currentYear);
  return currentOrFuture.length > 0 ? currentOrFuture : allUndrafted;
}
