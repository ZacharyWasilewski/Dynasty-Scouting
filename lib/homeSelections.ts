import type { Position, Prospect } from "@/types/prospect";
import { getDDScore, type LeagueFormat } from "@/lib/ddScore";
import { getDisplayedPreDraftScore } from "@/lib/prospects";
import { MIN_TRACKED_CLASS_YEAR } from "@/lib/classCycle";
import { computeCombinedHitRate, overallStats, selectionFromLeagueFormat } from "@/lib/analytics";

// The homepage's client sections each show a handful of players, but used to
// receive the whole prospect list (serialized into the page once per section).
// These pick, on the server, exactly the players each section can show in any
// league format, so the client logic and output stay identical.

export const HOME_FORMATS: LeagueFormat[] = ["1QB", "1QB_TEP", "SUPERFLEX", "SUPERFLEX_TEP"];
const FEATURED_POSITIONS: Position[] = ["QB", "RB", "WR", "TE"];

export function topByPosition(prospects: Prospect[], format: LeagueFormat): { prospect: Prospect; score: number }[] {
  const scored = prospects
    .filter((p) => p.hasDraftData === true)
    .map((p) => ({ prospect: p, score: getDDScore(p, format) }))
    .filter((x): x is { prospect: Prospect; score: number } => x.score !== undefined);

  return FEATURED_POSITIONS.map((pos) => {
    const atPosition = scored.filter((x) => x.prospect.position === pos);
    return atPosition.length > 0 ? atPosition.sort((a, b) => b.score - a.score)[0] : undefined;
  })
    .filter((x): x is { prospect: Prospect; score: number } => x !== undefined)
    .sort((a, b) => b.score - a.score);
}

export function classTop3(prospects: Prospect[], classYear: string, format: LeagueFormat): { prospect: Prospect; score: number }[] {
  return prospects
    .filter((p) => p.draftClass === classYear && p.hasDraftData !== true)
    .map((p) => ({ prospect: p, score: getDisplayedPreDraftScore(p, format) }))
    .filter((x): x is { prospect: Prospect; score: number } => x.score !== undefined)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}

export function boardScore(p: Prospect, format: LeagueFormat): number | undefined {
  return p.hasDraftData === true ? getDDScore(p, format) : getDisplayedPreDraftScore(p, format);
}

export function boardTop3(prospects: Prospect[], format: LeagueFormat): { prospect: Prospect; score: number }[] {
  return prospects
    .map((p) => ({ prospect: p, score: boardScore(p, format) }))
    .filter((entry): entry is { prospect: Prospect; score: number } => entry.score !== undefined)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}

export function resolvedHistoryRange(prospects: Prospect[]): { oldest?: string; newest?: string } {
  const years = prospects
    .filter((p) => p.hasDraftData === true && p.hitMiss && Number(p.draftClass ?? 0) >= MIN_TRACKED_CLASS_YEAR)
    .map((p) => Number(p.draftClass ?? 0));
  if (years.length === 0) return {};
  return { oldest: String(Math.min(...years)), newest: String(Math.max(...years)) };
}

function unionById(lists: { prospect: Prospect }[][]): Prospect[] {
  const byId = new Map<string, Prospect>();
  for (const list of lists) for (const { prospect } of list) byId.set(prospect.id, prospect);
  return [...byId.values()];
}

export type TrackRecordData = {
  stats: ReturnType<typeof overallStats>;
  topTierByFormat: Record<LeagueFormat, ReturnType<typeof computeCombinedHitRate>>;
  modelPositions: number;
};

export function buildHomeData(prospects: Prospect[], classYear: string | undefined) {
  const topTierByFormat = Object.fromEntries(
    HOME_FORMATS.map((f) => [f, computeCombinedHitRate(prospects, ["Elite", "Blue Chip"], selectionFromLeagueFormat(f))])
  ) as TrackRecordData["topTierByFormat"];
  return {
    heroProspects: unionById(HOME_FORMATS.map((f) => topByPosition(prospects, f))),
    spotlightProspects: classYear ? unionById(HOME_FORMATS.map((f) => classTop3(prospects, classYear, f))) : [],
    showcaseProspects: unionById(HOME_FORMATS.map((f) => boardTop3(prospects, f))),
    historyRange: resolvedHistoryRange(prospects),
    trackRecord: {
      stats: overallStats(prospects),
      topTierByFormat,
      modelPositions: new Set(prospects.filter((p) => FEATURED_POSITIONS.includes(p.position as Position)).map((p) => p.position)).size,
    } satisfies TrackRecordData,
  };
}
