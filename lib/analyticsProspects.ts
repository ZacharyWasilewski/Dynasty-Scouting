import type { Prospect } from "@/types/prospect";

/**
 * The Research page's charts never read sub-score detail, photos, logos or
 * bios; dropping them cuts the per-player payload by roughly half. Every
 * other field is kept, so each chart computes exactly what it did before.
 */
export function toAnalyticsProspect(p: Prospect): Prospect {
  const slim: Prospect = { ...p };
  for (const key of Object.keys(slim) as (keyof Prospect)[]) {
    if (key === "subScores" || /photo|logo|bio|headshot/i.test(String(key))) delete slim[key];
  }
  return slim;
}
