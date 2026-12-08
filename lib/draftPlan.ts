import type { Prospect, Position } from "@/types/prospect";
import type { RosterPlayerInfo } from "@/lib/playerPhotos";
import type { SleeperDraft, SleeperLeague, SleeperRoster, SleeperTradedPick } from "@/lib/sleeper";
import { computeDraftSlots, type PositionNeed } from "@/lib/teamNeeds";
import { getActiveMockClass, getScoreForFormat, getTierForFormat, type MockQBFormat, type MockTEFormat } from "@/lib/mockDraft";
import { simulateRookieDrafts, pickLabel, type SimUserPick } from "@/lib/draftSim";
import { normalizeNameLoose } from "@/lib/schoolLookup";

/**
 * Team Sync's draft plan: who you can realistically get with the
 * picks you actually own, who's out of reach, and who will likely be
 * left for waivers. Built on simulateRookieDrafts (lib/draftSim.ts),
 * which uses the Mock Draft's own engine.
 */

export const DRAFT_PLAN_SIMS = 500;
const DEFAULT_ROUNDS = 4;

export interface PlanPlayer {
  id: string;
  name: string;
  position: string;
  school?: string;
  schoolLogoUrl?: string;
  photoUrl?: string;
  score: number | null;
  tier: string | null;
  /** Pre-Draft Score (not yet through the NFL draft) vs DD Score. */
  scoreKind: "PD" | "DD";
}

export interface PlanTarget extends PlanPlayer {
  /** 0-100: share of simulated drafts he was still there. */
  availablePct: number;
}

export interface PlanPick {
  round: number;
  /** "2.10" when the slot is known or projected, otherwise null. */
  label: string | null;
  overall: number | null;
  /** Team the pick came from, when it isn't the user's own. */
  via: string | null;
  bestBet: PlanTarget | null;
  others: PlanTarget[];
}

export interface PlanWaiver extends PlanPlayer {
  /** 0-100 share of sims he went undrafted; null for a real free agent. */
  undraftedPct: number | null;
  freeAgent: boolean;
}

export interface PlanTradeTarget extends PlanPlayer {
  /** "1.02–1.03" — where he usually goes, middle 80% of sims. */
  usualRange: string | null;
  undraftedPct: number;
}

export interface DraftPlan {
  /** Rookie draft season the picks belong to ("2027"). */
  season: string;
  position: Position;
  teams: number;
  rounds: number;
  /** sleeper = Sleeper's own order; final = last season's final
   *  standings; current = current standings; unknown = not set, odds
   *  averaged over every slot. */
  slotSource: "sleeper" | "final" | "current" | "unknown";
  sims: number;
  picks: PlanPick[];
  hasFirst: boolean;
  /** Top players at the position gone before the user's first pick in
   *  nearly every sim. */
  outOfReach: PlanPlayer[];
  waivers: PlanWaiver[];
  /** Only when the user has no picks in the tracked seasons. */
  tradeTargets: PlanTradeTarget[];
  /** Seasons checked that had no picks (e.g. ["2027"] when the plan
   *  fell through to 2028). */
  noPicksIn: string[];
}

function toPlayer(p: Prospect, qb: MockQBFormat, te: MockTEFormat): PlanPlayer {
  const score = getScoreForFormat(p, qb, te);
  return {
    id: p.id,
    name: p.name,
    position: p.position,
    school: p.school,
    schoolLogoUrl: p.schoolLogoUrl,
    photoUrl: p.photoUrl,
    score: score === undefined ? null : Math.round(score * 10) / 10,
    tier: getTierForFormat(p, qb, te) ?? null,
    scoreKind: p.hasDraftData === true ? "DD" : "PD",
  };
}

function seasonDraft(drafts: SleeperDraft[], season: string): SleeperDraft | undefined {
  return drafts.find((d) => d.season === season);
}

export function draftRounds(league: SleeperLeague, draft: SleeperDraft | undefined): number {
  const r = draft?.settings?.rounds ?? league.settings?.draft_rounds ?? DEFAULT_ROUNDS;
  return Number.isFinite(r) && r > 0 ? Math.min(Math.round(r), 10) : DEFAULT_ROUNDS;
}

/** Picks a roster owns in one season, after trades. */
export function ownedPicksForSeason(
  rosters: SleeperRoster[],
  tradedPicks: SleeperTradedPick[],
  season: string,
  rounds: number,
  myRosterId: number
): SimUserPick[] {
  const owned: SimUserPick[] = [];
  for (let round = 1; round <= rounds; round++) {
    for (const r of rosters) {
      const trade = tradedPicks.find((t) => t.season === season && t.round === round && t.roster_id === r.roster_id);
      const owner = trade ? trade.owner_id : r.roster_id;
      if (owner === myRosterId) owned.push({ round, originalRosterId: r.roster_id });
    }
  }
  return owned;
}

/** Slot per roster for a season's rookie draft, and where it came from. */
export function slotsForSeason(
  league: SleeperLeague,
  rosters: SleeperRoster[],
  draft: SleeperDraft | undefined,
  season: string
): { slots: Map<number, number> | undefined; source: DraftPlan["slotSource"] } {
  if (draft?.draft_order && Object.keys(draft.draft_order).length > 0) {
    const map = new Map<number, number>();
    for (const [userId, slot] of Object.entries(draft.draft_order)) {
      const roster = rosters.find((r) => r.owner_id === userId);
      if (roster) map.set(roster.roster_id, slot);
    }
    if (map.size === rosters.length) return { slots: map, source: "sleeper" };
  }
  if (Number(season) === Number(league.season) + 1) {
    if (league.status === "complete") return { slots: computeDraftSlots(rosters), source: "final" };
    const gamesPlayed = rosters.some((r) => (r.settings?.wins ?? 0) + (r.settings?.losses ?? 0) + (r.settings?.ties ?? 0) > 0);
    if (gamesPlayed) return { slots: computeDraftSlots(rosters), source: "current" };
  }
  return { slots: undefined, source: "unknown" };
}

/** The position the plan targets: the lightest spot on the roster. */
export function planPosition(needs: PositionNeed[]): Position | undefined {
  return [...needs].sort((a, b) => a.percentile - b.percentile)[0]?.position;
}

const cache = new Map<string, { at: number; plan: DraftPlan }>();
const CACHE_MS = 30 * 60 * 1000;

export function buildDraftPlan(args: {
  league: SleeperLeague;
  rosters: SleeperRoster[];
  tradedPicks: SleeperTradedPick[];
  drafts: SleeperDraft[];
  myRosterId: number;
  teamNames: Map<number, string>;
  prospects: Prospect[];
  needs: PositionNeed[];
  qbFormat: MockQBFormat;
  teFormat: MockTEFormat;
  sleeperIndex: Map<string, RosterPlayerInfo>;
  now?: Date;
  random?: () => number;
}): DraftPlan | null {
  const { league, rosters, tradedPicks, drafts, myRosterId, teamNames, prospects, needs, qbFormat, teFormat } = args;
  const position = planPosition(needs);
  if (!position || rosters.length < 2) return null;
  const teams = rosters.length;
  const scored = (p: Prospect) => getScoreForFormat(p, qbFormat, teFormat) !== undefined;

  // A class whose rookie draft already happened in this league: its
  // undrafted players at the position are real free agents now.
  const active = getActiveMockClass(args.now);
  const seasons = [active, String(Number(active) + 1)];
  let realFreeAgents: PlanWaiver[] = [];
  const upcoming: string[] = [];
  for (const s of seasons) {
    if (seasonDraft(drafts, s)?.status === "complete") {
      if (realFreeAgents.length === 0) realFreeAgents = freeAgents(args, s, position);
    } else {
      upcoming.push(s);
    }
  }

  const poolFor = (s: string) => prospects.filter((p) => p.draftClass === s && p.hasDraftData !== true && scored(p));
  const noPicksIn: string[] = [];
  let season: string | undefined;
  let owned: SimUserPick[] = [];
  for (const s of upcoming) {
    if (poolFor(s).length < teams) continue;
    const picks = ownedPicksForSeason(rosters, tradedPicks, s, draftRounds(league, seasonDraft(drafts, s)), myRosterId);
    if (picks.length > 0) {
      season = s;
      owned = picks;
      break;
    }
    noPicksIn.push(s);
  }
  const planSeason = season ?? upcoming.find((s) => poolFor(s).length >= teams);
  if (!planSeason) return null;

  const pool = poolFor(planSeason);
  const draft = seasonDraft(drafts, planSeason);
  const rounds = draftRounds(league, draft);
  const { slots, source } = slotsForSeason(league, rosters, draft, planSeason);

  const key = JSON.stringify([
    league.league_id, myRosterId, planSeason, rounds, qbFormat, teFormat, position, source,
    owned, slots ? [...slots] : null, pool.map((p) => [p.id, getScoreForFormat(p, qbFormat, teFormat)]),
    realFreeAgents.map((w) => w.id),
  ]);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS && !args.random) return hit.plan;

  const sims = DRAFT_PLAN_SIMS;
  const result = simulateRookieDrafts({
    pool, rosterIds: rosters.map((r) => r.roster_id), rounds, qbFormat, teFormat,
    userPicks: owned, slots, needPosition: position, sims, random: args.random,
  });

  const atPosition = pool
    .filter((p) => p.position === position)
    .sort((a, b) => (getScoreForFormat(b, qbFormat, teFormat) ?? 0) - (getScoreForFormat(a, qbFormat, teFormat) ?? 0));
  const pct = (n: number | undefined) => Math.round(((n ?? 0) / sims) * 100);

  // Best bet per pick first (never the same player twice), then the
  // other options, leaving out anyone who is a best bet elsewhere.
  const odds = result.perPick.map((u) =>
    atPosition
      .map((p) => ({ p, availablePct: pct(u.available.get(p.id)) }))
      .filter((x) => x.availablePct >= 5)
  );
  const usedBestBets = new Set<string>();
  const bestBets = odds.map((withOdds) => {
    const best = withOdds.find((x) => x.availablePct >= 50 && !usedBestBets.has(x.p.id))
      ?? withOdds.find((x) => x.availablePct >= 30 && !usedBestBets.has(x.p.id));
    if (best) usedBestBets.add(best.p.id);
    return best;
  });
  const shownOthers = new Set<string>();
  const picks: PlanPick[] = result.perPick.map((u, i) => {
    const overall = u.slot !== null ? (u.round - 1) * teams + u.slot : null;
    const best = bestBets[i];
    const others = odds[i]!.filter((x) => !usedBestBets.has(x.p.id) && !shownOthers.has(x.p.id)).slice(0, 2);
    others.forEach((x) => shownOthers.add(x.p.id));
    return {
      round: u.round,
      label: overall !== null ? pickLabel(overall, teams) : null,
      overall,
      via: u.originalRosterId !== myRosterId ? teamNames.get(u.originalRosterId) ?? null : null,
      bestBet: best ? { ...toPlayer(best.p, qbFormat, teFormat), availablePct: best.availablePct } : null,
      others: others.map((x) => ({ ...toPlayer(x.p, qbFormat, teFormat), availablePct: x.availablePct })),
    };
  });

  const firstPick = result.perPick[0];
  const outOfReach = firstPick
    ? atPosition.slice(0, 5).filter((p) => pct(firstPick.available.get(p.id)) < 5).slice(0, 3).map((p) => toPlayer(p, qbFormat, teFormat))
    : [];

  const simWaivers: PlanWaiver[] = atPosition
    .map((p) => ({ p, undraftedPct: pct(result.undrafted.get(p.id)) }))
    .filter((x) => x.undraftedPct >= 40)
    .slice(0, 4)
    .map((x) => ({ ...toPlayer(x.p, qbFormat, teFormat), undraftedPct: x.undraftedPct, freeAgent: false }));

  const tradeTargets: PlanTradeTarget[] = owned.length > 0 ? [] : atPosition.slice(0, 3).map((p) => {
    const at = [...(result.draftedAt.get(p.id) ?? [])].sort((a, b) => a - b);
    let usualRange: string | null = null;
    if (at.length > 0) {
      const lo = pickLabel(at[Math.floor(at.length * 0.1)]!, teams);
      const hi = pickLabel(at[Math.min(at.length - 1, Math.floor(at.length * 0.9))]!, teams);
      usualRange = lo === hi ? lo : `${lo}–${hi}`;
    }
    return { ...toPlayer(p, qbFormat, teFormat), usualRange, undraftedPct: pct(result.undrafted.get(p.id)) };
  });

  const plan: DraftPlan = {
    season: planSeason,
    position,
    teams,
    rounds,
    slotSource: source,
    sims,
    picks,
    hasFirst: owned.some((p) => p.round === 1),
    outOfReach,
    waivers: realFreeAgents.length > 0 ? realFreeAgents : simWaivers,
    tradeTargets,
    noPicksIn,
  };
  if (!args.random) {
    if (cache.size > 300) cache.delete(cache.keys().next().value as string);
    cache.set(key, { at: Date.now(), plan });
  }
  return plan;
}

/** Prospects from a class whose rookie draft is done in this league
 *  that nobody rostered: actual free agents. */
function freeAgents(
  args: { rosters: SleeperRoster[]; sleeperIndex: Map<string, RosterPlayerInfo>; prospects: Prospect[]; qbFormat: MockQBFormat; teFormat: MockTEFormat },
  season: string,
  position: Position
): PlanWaiver[] {
  if (args.sleeperIndex.size === 0) return [];
  const key = (n: string) => normalizeNameLoose(n).replace(/\s+(jr|sr|ii|iii|iv|v)$/, "");
  const rostered = new Set<string>();
  for (const r of args.rosters) {
    for (const id of r.players ?? []) {
      const info = args.sleeperIndex.get(id);
      if (info) rostered.add(key(info.name));
    }
  }
  return args.prospects
    .filter((p) => p.draftClass === season && p.position === position && !rostered.has(key(p.name)))
    .map((p) => ({ p, score: getScoreForFormat(p, args.qbFormat, args.teFormat) }))
    .filter((x) => x.score !== undefined)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    .slice(0, 4)
    .map((x) => ({ ...toPlayer(x.p, args.qbFormat, args.teFormat), undraftedPct: null, freeAgent: true }));
}
