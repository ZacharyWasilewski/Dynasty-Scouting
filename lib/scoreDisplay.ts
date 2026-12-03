/**
 * Scores are shown to one decimal. A player just under a tier line (say 79.96
 * on an 80 line) would round up to "80.0" while still sitting in the tier below,
 * which reads like a bug. Anything that would round across a tier line is
 * rounded down to the tenth instead, so the number on screen never reaches a
 * line the player has not actually crossed.
 *
 * Kept free of imports so scoring code can use it without an import cycle; a
 * test keeps this list in step with DD_TIER_DEFINITIONS in lib/tiers.ts.
 */
export const TIER_LINES = [30, 40, 50, 60, 70, 80, 90] as const;

export function belowTierLineSafe(value: number): number {
  const rounded = Math.round(value * 10) / 10;
  if (rounded === value) return value;
  for (const line of TIER_LINES) {
    if (value < line && rounded >= line) return Math.floor(value * 10) / 10;
  }
  return value;
}

/** Scores at or above this get the gold "perfect" treatment (rings, badges).
 * Used to be exactly 100, but with every stage scaled so only its single best
 * player reads 100, the gold treatment would almost never appear. */
export const GENERATIONAL_MIN = 95;
export const isGenerationalScore = (value: number | undefined | null): boolean =>
  typeof value === "number" && value >= GENERATIONAL_MIN;
