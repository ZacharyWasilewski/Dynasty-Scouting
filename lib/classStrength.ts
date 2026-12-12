import type { Prospect, Tier } from "@/types/prospect";
import { getDDTier, type LeagueFormat } from "@/lib/ddScore";
import { getDisplayedPreDraftScore } from "@/lib/prospects";
import { displayFormatAdjustment } from "@/lib/formatAdjustment";
import { belowTierLineSafe } from "@/lib/scoreDisplay";
import { getTierForScore } from "@/lib/tiers";
import { MIN_TRACKED_CLASS_YEAR } from "@/lib/classCycle";

/**
 * Class-page summary math ("Class at a Glance", class strength), moved out
 * of ClassYearContent unchanged so the server can compute the parts that
 * need the whole database.
 */

// A prospect's tier for the "Class at a Glance" summary — now format-
// aware. Real, reported bug this replaces: the summary used to
// always compute against a fixed 1QB baseline no matter which format
// the rankings table below was actually showing, so the Blue Chip+ rate
// and tier distribution silently stopped matching the table the
// moment someone toggled format — the same class of inconsistency
// already fixed once on the player profile's Class Rank.
export function tierForProspect(p: Prospect, format: LeagueFormat): Tier | undefined {
  if (p.hasDraftData === true) return getDDTier(p, format);
  // Real gap this closes: this used to call getTierForScore directly
  // on the raw p.preDraftScore, which was correct at the time this
  // function was first written — getDisplayedPreDraftScore didn't
  // accept a format parameter yet. That capability was added later
  // (for the TEP/SF devy adjustment), but this call site was never
  // updated to actually use it, so this summary kept computing
  // against the flat, unadjusted score even after the rest of the
  // site started respecting format for devy prospects.
  return getTierForScore(getDisplayedPreDraftScore(p, format));
}

export function eliteRate(prospects: Prospect[], format: LeagueFormat): number | undefined {
  let eliteCount = 0;
  let total = 0;
  for (const p of prospects) {
    const tier = tierForProspect(p, format);
    if (!tier) continue;
    total++;
    if (tier === "Elite" || tier === "Blue Chip") eliteCount++;
  }
  return total > 0 ? (eliteCount / total) * 100 : undefined;
}

// Upcoming/devy classes should never be judged against final DD Score
// outcomes. Historical prospects are compared at the same PRE-DRAFT stage,
// using the pre-draft value that was recorded for them and the exact same
// format adjustment currently applied to a live devy board.
function preDraftScoreForComparison(p: Prospect, format: LeagueFormat): number | undefined {
  if (p.preDraftScore === undefined) return undefined;
  return belowTierLineSafe(Math.max(0, Math.min(100, p.preDraftScore + displayFormatAdjustment(p.position, format))));
}

export function preDraftTierForComparison(p: Prospect, format: LeagueFormat): Tier | undefined {
  return getTierForScore(preDraftScoreForComparison(p, format));
}

function preDraftEliteCount(prospects: Prospect[], format: LeagueFormat): number {
  let eliteCount = 0;
  for (const p of prospects) {
    const tier = preDraftTierForComparison(p, format);
    if (tier === "Elite" || tier === "Blue Chip") eliteCount++;
  }
  return eliteCount;
}

const MIN_FINALIZED_CLASS_YEAR = MIN_TRACKED_CLASS_YEAR;

// Finalized class size is calculated independently of pre-draft score
// availability so the denominator represents the real drafted class pool,
// not merely the subset with recorded historical pre-draft scores.
function finalizedHistoricalClassSizes(prospects: Prospect[], classYear: string): Prospect[][] {
  const targetYear = Number(classYear);
  const byYear = new Map<string, Prospect[]>();

  for (const p of prospects) {
    const year = Number(p.draftClass);
    if (!p.draftClass || !Number.isFinite(year)) continue;
    if (year < MIN_FINALIZED_CLASS_YEAR || year >= targetYear) continue;
    if (p.hasDraftData !== true) continue;

    const group = byYear.get(p.draftClass) ?? [];
    group.push(p);
    byYear.set(p.draftClass, group);
  }

  return [...byYear.values()].filter((group) => group.length > 0);
}

// Only about 48 players are drafted each year (4 rounds of 12), so class
// strength is judged on the top 48 of a class rather than the whole board:
// early devy boards carry many prospects who will never be drafted, and
// counting them would dilute the Blue Chip+ rate. The same top-48 rule is applied
// to every historical class so the comparison is like for like.
const CLASS_POOL_SIZE = 48;

export function topPool(prospects: Prospect[], format: LeagueFormat): Prospect[] {
  return [...prospects]
    .filter((p) => scoreForProspect(p, format) !== undefined)
    .sort((a, b) => (scoreForProspect(b, format) ?? -Infinity) - (scoreForProspect(a, format) ?? -Infinity))
    .slice(0, CLASS_POOL_SIZE);
}

// Blue Chip+ share of a live pre-draft class's top 48 by Pre-Draft Score. The
// denominator is always the pool size, so a thin early board can't inflate it.
function preDraftTopPoolEliteRate(prospects: Prospect[], format: LeagueFormat): number | undefined {
  const pool = [...prospects]
    .filter((p) => preDraftScoreForComparison(p, format) !== undefined)
    .sort((a, b) => (preDraftScoreForComparison(b, format) ?? -Infinity) - (preDraftScoreForComparison(a, format) ?? -Infinity))
    .slice(0, CLASS_POOL_SIZE);
  if (pool.length === 0) return undefined;
  return (preDraftEliteCount(pool, format) / CLASS_POOL_SIZE) * 100;
}

// Blue Chip+ share of a finalized class's top 48 measured at the PRE-DRAFT
// stage, so a live class (scored on Pre-Draft Score) is compared with history
// on the same stage rather than against post-draft DD Scores.
function historicalPreDraftEliteRate(group: Prospect[], format: LeagueFormat): number | undefined {
  const pool = [...group]
    .filter((p) => preDraftScoreForComparison(p, format) !== undefined)
    .sort((a, b) => (preDraftScoreForComparison(b, format) ?? -Infinity) - (preDraftScoreForComparison(a, format) ?? -Infinity))
    .slice(0, CLASS_POOL_SIZE);
  if (pool.length === 0) return undefined;
  return (preDraftEliteCount(pool, format) / pool.length) * 100;
}

function historicalRate(group: Prospect[], format: LeagueFormat, stage: "dd" | "preDraft"): number | undefined {
  return stage === "preDraft" ? historicalPreDraftEliteRate(group, format) : eliteRate(topPool(group, format), format);
}

// The benchmark for an upcoming class remains the actual average Blue Chip+ rate
// produced by finalized drafted rookie classes. Only the live devy class uses
// the size-normalized denominator, because its early prospect pool is inflated.
function averageHistoricalClassEliteRate(
  prospects: Prospect[],
  classYear: string,
  format: LeagueFormat,
  stage: "dd" | "preDraft" = "dd"
): { rate: number | undefined; classesCompared: number } {
  const groups = finalizedHistoricalClassSizes(prospects, classYear);
  const rates = groups
    .map((group) => historicalRate(group, format, stage))
    .filter((rate): rate is number => rate !== undefined);

  return {
    rate: rates.length > 0 ? rates.reduce((sum, rate) => sum + rate, 0) / rates.length : undefined,
    classesCompared: rates.length,
  };
}

function classStrengthPercentile(
  prospects: Prospect[],
  classYear: string,
  format: LeagueFormat,
  currentRate: number | undefined,
  stage: "dd" | "preDraft" = "dd"
): number | undefined {
  if (currentRate === undefined) return undefined;
  const rates = finalizedHistoricalClassSizes(prospects, classYear)
    .map((group) => historicalRate(group, format, stage))
    .filter((rate): rate is number => rate !== undefined);
  if (!rates.length) return undefined;
  return (rates.filter((rate) => rate <= currentRate).length / rates.length) * 100;
}

function strengthLabel(isPreDraftClass: boolean) {
  // An upcoming class is still accumulating college data, so this label
  // describes the maturity of the evaluation rather than prematurely
  // issuing a final verdict on the class itself.
  return isPreDraftClass ? "Early Evaluation" : undefined;
}

export function ordinal(value: number): string {
  const mod100 = value % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${value}th`;
  switch (value % 10) {
    case 1: return `${value}st`;
    case 2: return `${value}nd`;
    case 3: return `${value}rd`;
    default: return `${value}th`;
  }
}

// A position's strength is the value its players add inside the draftable
// pool: the sum of (score - the 48th-best score in the class) over the class's
// top 48. Players outside the top 48 contribute nothing, so a position isn't
// dragged down by a long tail of weak prospects (five elite RBs and fifteen
// poor ones still reads as an RB strength), while depth inside the pool still
// counts.
export function positionStrengths(classProspects: Prospect[], format: LeagueFormat): { position: string; value: number }[] {
  const pool = topPool(classProspects, format);
  if (pool.length === 0) return [];
  const cutoff = scoreForProspect(pool[pool.length - 1]!, format) ?? 0;
  const byPosition = new Map<string, number>();
  for (const p of pool) {
    const value = (scoreForProspect(p, format) ?? cutoff) - cutoff;
    byPosition.set(p.position, (byPosition.get(p.position) ?? 0) + value);
  }
  return [...byPosition.entries()].map(([position, value]) => ({ position, value })).sort((a, b) => b.value - a.value);
}

export function strongestPosition(classProspects: Prospect[], format: LeagueFormat): string | undefined {
  return positionStrengths(classProspects, format)[0]?.position;
}

export function scoreForProspect(p: Prospect, format: LeagueFormat): number | undefined {
  if (p.hasDraftData === true) {
    if (format === "1QB") return p.ddScore1QB;
    if (format === "1QB_TEP") return p.ddScore1QBTEP;
    if (format === "SUPERFLEX") return p.ddScoreSuperflex;
    return p.ddScoreSuperflexTEP;
  }
  // Same fix as tierForProspect above — this now correctly uses the
  // format-adjusted Pre-Draft Score, so the "highest graded" devy
  // prospect can actually change when the format toggle does (e.g.
  // a QB overtaking an RB in Superflex), matching how the drafted
  // branch above it already behaves.
  return getDisplayedPreDraftScore(p, format);
}

export type ClassStrength = {
  benchmark: { rate: number | undefined; classesCompared: number };
  percentile: number | undefined;
};

function classStage(classProspects: Prospect[]) {
  const classYear = classProspects[0]?.draftClass ?? "";
  const isPreDraftClass = classProspects.length > 0 && classProspects.every((p) => p.hasDraftData !== true);
  return { classYear, isPreDraftClass };
}

function classEliteRateFor(classProspects: Prospect[], format: LeagueFormat, isPreDraftClass: boolean): number | undefined {
  return isPreDraftClass
    ? preDraftTopPoolEliteRate(classProspects, format)
    : eliteRate(topPool(classProspects, format), format);
}

/**
 * The two numbers that need the whole database: the historical average
 * Blue Chip+ rate and this class's percentile against past classes.
 * Computed on the server for every format so the class page doesn't ship
 * all ~1,600 prospects to the browser just to derive them.
 */
export function classStrengthForFormat(classProspects: Prospect[], allProspects: Prospect[], format: LeagueFormat): ClassStrength {
  const { classYear, isPreDraftClass } = classStage(classProspects);
  const classEliteRate = classEliteRateFor(classProspects, format, isPreDraftClass);
  const benchmark = averageHistoricalClassEliteRate(allProspects, isPreDraftClass ? classYear : "9999", format, isPreDraftClass ? "preDraft" : "dd");
  // Drafted classes are ranked among every finalized class (themselves
  // included); a live pre-draft class is ranked against past classes only.
  const percentile = classStrengthPercentile(allProspects, isPreDraftClass ? classYear : "9999", format, classEliteRate, isPreDraftClass ? "preDraft" : "dd");
  return { benchmark, percentile };
}

export const CLASS_FORMATS: LeagueFormat[] = ["1QB", "1QB_TEP", "SUPERFLEX", "SUPERFLEX_TEP"];

export function classStrengthByFormat(classProspects: Prospect[], allProspects: Prospect[]): Record<LeagueFormat, ClassStrength> {
  return Object.fromEntries(CLASS_FORMATS.map((f) => [f, classStrengthForFormat(classProspects, allProspects, f)])) as Record<LeagueFormat, ClassStrength>;
}

export function computeClassSummary(classProspects: Prospect[], strength: ClassStrength, format: LeagueFormat) {
  const { isPreDraftClass } = classStage(classProspects);
  const tierCounts: Record<string, number> = {};
  let resolvedCount = 0;
  for (const p of classProspects) {
    const tier = tierForProspect(p, format);
    if (tier) {
      tierCounts[tier] = (tierCounts[tier] ?? 0) + 1;
      resolvedCount++;
    }
  }

  const ranked = [...classProspects].sort((a, b) => {
    const aDrafted = a.hasDraftData === true;
    const bDrafted = b.hasDraftData === true;
    if (aDrafted !== bDrafted) return aDrafted ? -1 : 1;
    return (scoreForProspect(b, format) ?? -Infinity) - (scoreForProspect(a, format) ?? -Infinity);
  });
  const topProspect = ranked.length > 0 ? ranked[0] : undefined;

  return {
    tierCounts,
    resolvedCount,
    classEliteRate: classEliteRateFor(classProspects, format, isPreDraftClass),
    benchmark: strength.benchmark,
    percentile: strength.percentile,
    strength: strengthLabel(isPreDraftClass),
    strongestPosition: strongestPosition(classProspects, format),
    isPreDraftClass,
    topProspect,
  };
}
