import type { Position, Prospect, Tier } from "@/types/prospect";
import { evaluationStage, scopedRanks } from "@/lib/rankingScope";
import { playerMatches } from "@/lib/search";
import { applyFormatAdjustment } from "@/lib/formatAdjustment";
import { ALL_POSITIONS, ALL_TIERS, getDisplayedPreDraftScore } from "@/lib/prospects";
import { getTierForScore, getTierForStageScore } from "@/lib/tiers";
import { getDDScore, getDDTier, getRankForFormat, type LeagueFormat } from "@/lib/ddScore";
import { describeScoreType, parseScoreType, scoreForType, type ScoreType } from "@/lib/scoreType";
import type { MarketEntry } from "@/lib/marketGap";
import { canonicalSchool } from "@/lib/schoolMapping";

/**
 * The rankings list's filter/sort logic, moved out of RankingsTable
 * unchanged so the Players page can work out its first page on the server
 * (no full prospect list in the HTML) with exactly the code the table runs
 * in the browser.
 */

export type SortKey =
  | "rank"
  | "name"
  | "position"
  | "school"
  | "draftClass"
  | "preDraftScore"
  | "score"
  | "tier"
  | "marketGap"

export const DEFAULT_DIR: Record<SortKey, "asc" | "desc"> = {
  rank: "asc",
  name: "asc",
  position: "asc",
  school: "asc",
  draftClass: "desc",
  preDraftScore: "desc",
  score: "desc",
  tier: "asc",
  marketGap: "desc",
};

export const TIER_ORDER: Record<Tier, number> = {
  Elite: 1,
  "Blue Chip": 2,
  Starter: 3,
  Flex: 4,
  "Upside Shot": 5,
  Bench: 6,
  "Taxi Squad": 7,
  "Roster Clogger": 8,
};

export const PAGE_SIZE = 50;

// Upcoming prospects still use the same tier scale and visual language as
// drafted players. The underlying score is Pre-Draft Score until draft data
// exists, but the left accent, score color, filters, and tier dividers should
// never disappear just because the prospect has not been drafted yet.
export function displayedScore(p: Prospect, format: LeagueFormat): number | undefined {
  return p.hasDraftData ? getDDScore(p, format) : getDisplayedPreDraftScore(p, format);
}

export function displayedRawScore(p: Prospect, format: LeagueFormat): number | undefined {
  return applyFormatAdjustment(p.rawScore, p.position, format, "raw");
}

export function displayedTier(p: Prospect, format: LeagueFormat, earlyWatchMode = false, scoreType: ScoreType = "auto"): Tier | undefined {
  // A non-default score type is graded on its own value, so its colors and
  // tier labels follow that score instead of staying on the DD Score tier.
  if (scoreType !== "auto") return getTierForStageScore(scoreForType(p, scoreType, format), scoreType);
  return p.hasDraftData
    ? getDDTier(p, format)
    : getTierForScore(earlyWatchMode
        ? displayedRawScore(p, format)
        : getDisplayedPreDraftScore(p, format));
}

export function sortValue(p: Prospect, key: SortKey): string | number {
  switch (key) {
    case "rank":
      return p.rank ?? Number.POSITIVE_INFINITY;
    case "name":
      return p.name.toLowerCase();
    case "position":
      return p.position;
    case "school":
      return (p.school ?? "").toLowerCase();
    case "draftClass":
      return p.draftClass ?? "";
    case "preDraftScore":
    case "score":
    case "tier":
    case "marketGap":
      // Unreachable in practice — all three are intercepted by their
      // own format-aware branches before this function is ever
      // called for them (see the sort comparator below). Kept here
      // only so the switch stays exhaustive against SortKey; the
      // values that used to live here (a flat getDisplayedPreDraftScore(p)
      // with no format, p.ddScore, p.tier) were the actual bug —
      // static, non-format-aware values used for sorting while the
      // table displays format-aware ones.
      return 0;
  }
}

export const VALID_SORT_KEYS: SortKey[] = ["rank", "name", "position", "school", "draftClass", "preDraftScore", "score", "tier", "marketGap"];

export type RankingsFilterState = {
  query: string;
  position: Position | "all";
  tier: Tier | "all";
  format: LeagueFormat;
  earlyWatchMode?: boolean;
  stageFilter: string;
  outcomeFilter: string;
  scoreType: ScoreType;
  schoolFilter: string;
};

export function filterRankings(prospects: Prospect[], { query, position, tier, format, earlyWatchMode, stageFilter, outcomeFilter, scoreType, schoolFilter }: RankingsFilterState): Prospect[] {
    const q = query.trim().toLowerCase();
    return prospects.filter((p) => {
      if (schoolFilter && canonicalSchool(p.school) !== canonicalSchool(schoolFilter)) return false;
      if (stageFilter !== "all" && evaluationStage(p) !== stageFilter) return false;
      const outcome = p.hitMiss ?? (p.finish?.toUpperCase() === "RP" ? "RP" : "unresolved");
      if (outcomeFilter !== "all" && outcome !== outcomeFilter) return false;
      if (q && !playerMatches(p, q)) return false;
      if (position !== "all" && p.position !== position) return false;
      if (tier !== "all" && displayedTier(p, format, earlyWatchMode, scoreType) !== tier) return false;
      return true;
    });
}

export type RankingsSortState = {
  sortKey: SortKey;
  sortDir: "asc" | "desc";
  format: LeagueFormat;
  collectionRankMap: Map<string, number> | null;
  rawScoreRankMap: Map<string, number> | null;
  earlyWatchMode?: boolean;
  scoreType: ScoreType;
  marketGaps: Map<string, { gap: number }> | null;
};

export function sortRankings(filtered: Prospect[], { sortKey, sortDir, format, collectionRankMap, rawScoreRankMap, earlyWatchMode, scoreType, marketGaps }: RankingsSortState): Prospect[] {
    const copy = [...filtered];
    copy.sort((a, b) => {
      if (sortKey === "marketGap") {
        const ag = marketGaps?.get(a.id)?.gap;
        const bg = marketGaps?.get(b.id)?.gap;
        if (ag === undefined && bg === undefined) return 0;
        if (ag === undefined) return 1;
        if (bg === undefined) return -1;
        return sortDir === "asc" ? ag - bg : bg - ag;
      }
      if (sortKey === "rank") {
        const rankFor = (p: Prospect) => rawScoreRankMap?.get(p.id) ?? collectionRankMap?.get(p.id) ?? getRankForFormat(p, format) ?? Number.POSITIVE_INFINITY;
        const cmp = rankFor(a) - rankFor(b);
        return sortDir === "asc" ? cmp : -cmp;
      }
      if (sortKey === "score") {
        const av = (scoreType === "auto" ? (earlyWatchMode ? displayedRawScore(a, format) : displayedScore(a, format)) : scoreForType(a, scoreType, format)) ?? -1;
        const bv = (scoreType === "auto" ? (earlyWatchMode ? displayedRawScore(b, format) : displayedScore(b, format)) : scoreForType(b, scoreType, format)) ?? -1;
        const cmp = av < bv ? -1 : av > bv ? 1 : 0;
        return sortDir === "asc" ? cmp : -cmp;
      }
      if (sortKey === "tier") {
        const av = displayedTier(a, format, earlyWatchMode, scoreType) ? TIER_ORDER[displayedTier(a, format, earlyWatchMode, scoreType)!] : 99;
        const bv = displayedTier(b, format, earlyWatchMode, scoreType) ? TIER_ORDER[displayedTier(b, format, earlyWatchMode, scoreType)!] : 99;
        const cmp = av < bv ? -1 : av > bv ? 1 : 0;
        return sortDir === "asc" ? cmp : -cmp;
      }
      if (sortKey === "preDraftScore") {
        const av = (earlyWatchMode ? displayedRawScore(a, format) : getDisplayedPreDraftScore(a, format)) ?? -1;
        const bv = (earlyWatchMode ? displayedRawScore(b, format) : getDisplayedPreDraftScore(b, format)) ?? -1;
        const cmp = av < bv ? -1 : av > bv ? 1 : 0;
        if (cmp !== 0) return sortDir === "asc" ? cmp : -cmp;
        // Early-watch classes are ordered by score. When raw scores tie,
        // preserve the authoritative class rank so rows and round boundaries
        // remain in the same order as the displayed rank column.
        if (earlyWatchMode) {
          const ar = rawScoreRankMap?.get(a.id) ?? collectionRankMap?.get(a.id) ?? getRankForFormat(a, format) ?? Number.POSITIVE_INFINITY;
          const br = rawScoreRankMap?.get(b.id) ?? collectionRankMap?.get(b.id) ?? getRankForFormat(b, format) ?? Number.POSITIVE_INFINITY;
          return ar - br;
        }
        return 0;
      }
      const av = sortValue(a, sortKey);
      const bv = sortValue(b, sortKey);
      const cmp = av < bv ? -1 : av > bv ? 1 : 0;
      return sortDir === "asc" ? cmp : -cmp;
    });
    return copy;
}

/** The list state a rankings URL asks for, parsed exactly as the table's
 *  initial state is. */
export type RankingsUrlState = {
  query: string;
  position: Position | "all";
  tier: Tier | "all";
  scoreType: ScoreType;
  sortKey: SortKey;
  sortDir: "asc" | "desc";
  page: number;
  schoolFilter: string;
  stageFilter: string;
  outcomeFilter: string;
};

export function parseRankingsUrlState(get: (key: string) => string | null, earlyWatchMode?: boolean): RankingsUrlState {
  const urlPosition = get("position");
  const urlTier = get("tier");
  const urlPage = get("page");
  const urlSort = get("sort") as SortKey | null;
  const urlDir = get("dir");
  const sortKey: SortKey = urlSort && VALID_SORT_KEYS.includes(urlSort)
    ? urlSort
    : (earlyWatchMode ? "preDraftScore" : "rank");
  const n = urlPage ? Number(urlPage) : 1;
  return {
    query: get("q") ?? "",
    position: urlPosition && ALL_POSITIONS.includes(urlPosition as Position) ? (urlPosition as Position) : "all",
    tier: urlTier && ALL_TIERS.includes(urlTier as Tier) ? (urlTier as Tier) : "all",
    scoreType: parseScoreType(get("scoreType")),
    sortKey,
    sortDir: urlDir === "desc" ? "desc" : DEFAULT_DIR[sortKey],
    page: Number.isFinite(n) && n > 0 ? n : 1,
    schoolFilter: (get("school") ?? "").trim(),
    stageFilter: get("stage") ?? "all",
    outcomeFilter: get("outcome") ?? "all",
  };
}

/** Identifies a list view; the server preview is only shown while the
 *  table's live state still has this key. */
export function rankingsStateKey(s: RankingsUrlState): string {
  return JSON.stringify([s.query, s.position, s.tier, s.scoreType, s.sortKey, s.sortDir, s.page, s.schoolFilter, s.stageFilter, s.outcomeFilter]);
}

export const PREVIEW_FORMATS: LeagueFormat[] = ["1QB", "1QB_TEP", "SUPERFLEX", "SUPERFLEX_TEP"];

/**
 * What the Players page needs to draw its first screen before the full list
 * has loaded: the rows of the requested page (for every format, since the
 * saved format is only known in the browser) plus the few whole-list facts
 * the table shows. Only valid for the global Players list (no collection
 * ranks, no early-watch mode, no market data).
 */
export type RankingsPreview = {
  key: string;
  rows: Prospect[];
  byFormat: Record<LeagueFormat, { ids: string[]; total: number; page: number; ranks: Record<string, number> }>;
  anyDrafted: boolean;
  /** Label and stages of the "auto" score column, which depend on the whole list. */
  autoDescription: ReturnType<typeof describeScoreType>;
};

export function buildRankingsPreview(prospects: Prospect[], state: RankingsUrlState): RankingsPreview {
  const rows = new Map<string, Prospect>();
  const byFormat = {} as RankingsPreview["byFormat"];
  for (const format of PREVIEW_FORMATS) {
    const filtered = filterRankings(prospects, { ...state, format, earlyWatchMode: undefined });
    const sorted = sortRankings(filtered, { sortKey: state.sortKey, sortDir: state.sortDir, format, collectionRankMap: null, rawScoreRankMap: null, earlyWatchMode: undefined, scoreType: state.scoreType, marketGaps: null });
    const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
    const page = Math.min(state.page, totalPages);
    const items = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    const scoped = scopedRanks(prospects, format);
    const ranks: Record<string, number> = {};
    for (const p of items) {
      rows.set(p.id, p);
      const r = scoped.get(p.id);
      if (r !== undefined) ranks[p.id] = r;
    }
    byFormat[format] = { ids: items.map((p) => p.id), total: sorted.length, page, ranks };
  }
  return {
    key: rankingsStateKey(state),
    rows: [...rows.values()],
    byFormat,
    anyDrafted: prospects.some((p) => p.hasDraftData === true),
    autoDescription: describeScoreType(prospects, "auto", undefined),
  };
}

export type { MarketEntry };

/** Drafted players per DD tier (the Players page's "Full Hierarchy" chart).
 *  Moved unchanged from RankingsPageContent so the server can count it too. */
export function tierCountsForFormat(prospects: Prospect[], format: LeagueFormat): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const p of prospects) {
    if (p.hasDraftData !== true) continue;
    const tier = getDDTier(p, format);
    if (tier) counts[tier] = (counts[tier] ?? 0) + 1;
  }
  return counts;
}

export function tierCountsByFormat(prospects: Prospect[]): Record<LeagueFormat, Record<string, number>> {
  return Object.fromEntries(PREVIEW_FORMATS.map((f) => [f, tierCountsForFormat(prospects, f)])) as Record<LeagueFormat, Record<string, number>>;
}
