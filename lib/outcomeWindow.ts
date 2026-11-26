/**
 * A hit can never turn into a miss, so a HIT is final the moment it is
 * recorded. A MISS is only final once the player's 3-4 year window has closed:
 * the sheet marks a miss that is still inside that window with the number of
 * seasons played, e.g. "BUST (2)", and such a player can still become a hit.
 * Those misses are treated as unresolved. A miss with no number is final.
 */
export const OPEN_WINDOW_MAX_SEASONS = 4;

export function isMissStillInWindow(finish: string | undefined, hitMiss: string | undefined): boolean {
  if (hitMiss !== "MISS") return false;
  const seasons = finish?.match(/\((\d+)\)/)?.[1];
  if (seasons === undefined) return false;
  return Number(seasons) <= OPEN_WINDOW_MAX_SEASONS;
}
