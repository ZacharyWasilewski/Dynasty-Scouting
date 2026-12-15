import type { Position, Prospect } from "@/types/prospect";
import { ddScoreForFormat, finishWeight, type LeagueFormatSelection } from "@/lib/analytics";
import { canonicalSchool, schoolDisplayName } from "@/lib/schoolMapping";

/**
 * School-level counts for Analytics → Schools. Purely descriptive: what each
 * program's drafted prospects scored and how their careers turned out.
 *
 * Populations (never mixed):
 * - Talent counts (score thresholds, drafted count, highest graded): every
 *   drafted prospect in the selected classes, on the selected format's DD Score.
 * - Results (hits, outcomes, points, Value Score, vs. grades): only classes in
 *   which every drafted player's outcome is final. In a class that is still
 *   open, hits are final at once but misses aren't, so partial results would
 *   overstate hit rates.
 * - Not-yet-drafted prospects are left out: their scores are pre-draft.
 */

export const SCORE_THRESHOLDS = [95, 90, 85, 80, 70, 60] as const;
export type ScoreThreshold = (typeof SCORE_THRESHOLDS)[number];

export const OUTCOME_KEYS = ["superstar", "stud", "mys", "1ys", "rp", "bench", "bust"] as const;
export type OutcomeKey = (typeof OUTCOME_KEYS)[number];

function outcomeKey(finish: string | undefined): OutcomeKey | undefined {
  const key = (finish ?? "").trim().toLowerCase().replace(/\s+/g, "");
  return (OUTCOME_KEYS as readonly string[]).includes(key) ? (key as OutcomeKey) : undefined;
}

/** A final Hit, a final Miss, or a final Role Player finish (neither). */
export type FinalOutcome = "hit" | "miss" | "neither";

export function finalOutcome(p: Prospect): FinalOutcome | undefined {
  if (p.hasDraftData !== true) return undefined;
  if (p.hitMiss === "HIT") return "hit";
  // A miss still inside the 3-4 year window carries a season count, e.g. "BUST (2)".
  const open = p.outcomePending === true || /\(\d+\)/.test(p.finish ?? "");
  if (open) return undefined;
  if (p.hitMiss === "MISS") return "miss";
  if (outcomeKey(p.finish) === "rp") return "neither";
  return undefined;
}

/** Draft classes in which every drafted prospect has a final outcome. */
export function completeClasses(prospects: Prospect[]): Set<string> {
  const open = new Set<string>();
  const seen = new Set<string>();
  for (const p of prospects) {
    if (p.hasDraftData !== true || !p.draftClass) continue;
    seen.add(p.draftClass);
    if (finalOutcome(p) === undefined) open.add(p.draftClass);
  }
  return new Set([...seen].filter((y) => !open.has(y)));
}

export interface SchoolFilters {
  selection: LeagueFormatSelection;
  position: Position | "ALL";
  /** Inclusive draft-class range, e.g. "2010" to "2026". */
  fromClass: string;
  toClass: string;
}

export interface SchoolRow {
  code: string;
  name: string;
  /** Drafted prospects in range (talent population). */
  drafted: number;
  thresholds: Record<ScoreThreshold, number>;
  /** Final careers in complete classes: hits + misses + Role Player finishes. */
  finished: number;
  hits: number;
  misses: number;
  /** hits / (hits + misses); Role Player finishes count as neither. */
  hitRate: number | null;
  /** Sum of the Weighted-mode values of every hit (Superstar 130 … One-Year Starter 65). */
  hitPoints: number;
  /** Analytics' Weighted Value Score: mean finish value of final careers, capped at 100. */
  valueScore: number | null;
  valueCount: number;
  outcomes: Record<OutcomeKey, number>;
  /** Hits and Misses that have a model hit chance, and those chances summed. */
  gradedCount: number;
  gradedHits: number;
  expectedHits: number;
  /** Hits, best outcome first, ties by DD Score in the selected format. */
  bestHits: Prospect[];
  /** Drafted prospects by DD Score in the selected format. */
  highestGraded: Prospect[];
  /** Every prospect in the database at this school, any class or position (the Players link). */
  allProspects: number;
}

function inRange(p: Prospect, f: SchoolFilters): boolean {
  const y = Number(p.draftClass);
  return Number.isFinite(y) && y >= Number(f.fromClass) && y <= Number(f.toClass);
}

/** Best outcome first, then higher DD Score in the selected format, then name. */
export function compareHits(a: Prospect, b: Prospect, selection: LeagueFormatSelection): number {
  return (
    (finishWeight(b.finish) ?? -1) - (finishWeight(a.finish) ?? -1) ||
    (ddScoreForFormat(b, selection) ?? -Infinity) - (ddScoreForFormat(a, selection) ?? -Infinity) ||
    a.name.localeCompare(b.name)
  );
}

function compareScore(a: Prospect, b: Prospect, selection: LeagueFormatSelection): number {
  return (ddScoreForFormat(b, selection) ?? -Infinity) - (ddScoreForFormat(a, selection) ?? -Infinity) || a.name.localeCompare(b.name);
}

export function computeSchoolStats(prospects: Prospect[], filters: SchoolFilters, complete = completeClasses(prospects)): SchoolRow[] {
  const allBySchool = new Map<string, number>();
  for (const p of prospects) {
    const code = canonicalSchool(p.school);
    if (code) allBySchool.set(code, (allBySchool.get(code) ?? 0) + 1);
  }

  const groups = new Map<string, Prospect[]>();
  for (const p of prospects) {
    if (p.hasDraftData !== true || !inRange(p, filters)) continue;
    if (filters.position !== "ALL" && p.position !== filters.position) continue;
    const code = canonicalSchool(p.school);
    if (!code) continue;
    const g = groups.get(code) ?? [];
    g.push(p);
    groups.set(code, g);
  }

  const rows: SchoolRow[] = [];
  for (const [code, drafted] of groups) {
    const thresholds = Object.fromEntries(SCORE_THRESHOLDS.map((t) => [t, 0])) as Record<ScoreThreshold, number>;
    for (const p of drafted) {
      const s = ddScoreForFormat(p, filters.selection);
      if (s === undefined) continue;
      for (const t of SCORE_THRESHOLDS) if (s >= t) thresholds[t] += 1;
    }

    const outcomes = Object.fromEntries(OUTCOME_KEYS.map((k) => [k, 0])) as Record<OutcomeKey, number>;
    let hits = 0, misses = 0, finished = 0, hitPoints = 0, valueSum = 0, valueCount = 0;
    let gradedCount = 0, gradedHits = 0, expectedHits = 0;
    const hitList: Prospect[] = [];
    for (const p of drafted) {
      if (!complete.has(p.draftClass ?? "")) continue;
      const result = finalOutcome(p);
      if (!result) continue;
      finished += 1;
      const key = outcomeKey(p.finish);
      if (key) outcomes[key] += 1;
      const weight = finishWeight(p.finish);
      if (weight !== undefined) { valueSum += weight; valueCount += 1; }
      if (result === "neither") continue;
      if (result === "hit") { hits += 1; hitPoints += weight ?? 0; hitList.push(p); }
      else misses += 1;
      if (typeof p.ddHitProbability === "number" && Number.isFinite(p.ddHitProbability)) {
        gradedCount += 1;
        expectedHits += p.ddHitProbability;
        if (result === "hit") gradedHits += 1;
      }
    }

    rows.push({
      code,
      name: schoolDisplayName(code),
      drafted: drafted.length,
      thresholds,
      finished,
      hits,
      misses,
      hitRate: hits + misses > 0 ? hits / (hits + misses) : null,
      hitPoints,
      valueScore: valueCount > 0 ? Math.min(100, valueSum / valueCount) : null,
      valueCount,
      outcomes,
      gradedCount,
      gradedHits,
      expectedHits,
      bestHits: hitList.sort((a, b) => compareHits(a, b, filters.selection)),
      highestGraded: [...drafted].sort((a, b) => compareScore(a, b, filters.selection)),
      allProspects: allBySchool.get(code) ?? drafted.length,
    });
  }
  return rows;
}

/** Default order: hits (Standard) or hit points (Weighted), then the other, then Blue Chip+ count, then name. */
export function compareSchools(a: SchoolRow, b: SchoolRow, weighted: boolean): number {
  const primary = weighted ? b.hitPoints - a.hitPoints : b.hits - a.hits;
  const secondary = weighted ? b.hits - a.hits : b.hitPoints - a.hitPoints;
  return primary || secondary || b.thresholds[80] - a.thresholds[80] || a.name.localeCompare(b.name);
}
