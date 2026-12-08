import type { Prospect, Position } from "@/types/prospect";
import { buildRanksWithinCollection } from "@/lib/ddScore";
import {
  TIER_ORDER,
  getRankForFormat,
  getScoreForFormat,
  getTierForFormat,
  mockLeagueFormat,
  type MockQBFormat,
  type MockTEFormat,
} from "@/lib/mockDraft";

/**
 * Simulated rookie drafts for Team Sync: "is this player still there
 * at my pick?" and "who goes undrafted?".
 *
 * The opponents use the Mock Draft's own Dynasty Database engine,
 * the same one Mock Draft forces for pre-draft classes (there are no
 * market rankings for a class the NFL hasn't drafted yet). The engine
 * itself (getSelectionWeight + weightedRandomPick in lib/mockDraft.ts)
 * re-ranks the whole board for every candidate on every pick, which
 * is fine for one interactive mock but far too slow for hundreds of
 * simulated drafts. createDDPicker below computes the exact same
 * weights with the per-pick work done once instead of once per
 * candidate; lib/__tests__/draftSim.test.ts checks pick-for-pick that
 * it makes the same selections as weightedRandomPick given the same
 * random numbers.
 */

interface PrecomputedProspect {
  p: Prospect;
  rank: number;
  score: number | undefined;
  tierIndex: number;
}

export interface DDPicker {
  /** Same result as weightedRandomPick(available, {engine: "DD", ...},
   *  undefined, overallPick, ddRankMap) for the same random() value. */
  pick(available: number[], overallPick: number, random: () => number): number;
  entries: PrecomputedProspect[];
}

export function createDDPicker(
  pool: Prospect[],
  teams: number,
  qbFormat: MockQBFormat,
  teFormat: MockTEFormat,
  ddRankMap: Map<string, number>
): DDPicker {
  const entries: PrecomputedProspect[] = pool.map((p) => ({
    p,
    rank: ddRankMap.get(p.id) ?? getRankForFormat(p, qbFormat, teFormat) ?? 999999,
    score: getScoreForFormat(p, qbFormat, teFormat),
    tierIndex: TIER_ORDER[getTierForFormat(p, qbFormat, teFormat) ?? "Roster Clogger"] ?? 99,
  }));

  function pick(available: number[], overallPick: number, random: () => number): number {
    const round = Math.floor((overallPick - 1) / teams) + 1;

    // The best-ranked available player with a score (first one in
    // board order on a tie, matching the stable sort in the engine).
    let best: PrecomputedProspect | undefined;
    for (const i of available) {
      const e = entries[i]!;
      if (e.score === undefined) continue;
      if (!best || e.rank < best.rank) best = e;
    }

    const weights: number[] = new Array(available.length).fill(0);
    let total = 0;
    if (best) {
      const bestScore = best.score as number;
      const bestTierIndex = best.tierIndex;
      for (let k = 0; k < available.length; k++) {
        const e = entries[available[k]!]!;
        if (e.score === undefined) continue;
        const tierGap = Math.max(0, e.tierIndex - bestTierIndex);
        const rankGap = Math.max(0, e.rank - best.rank);
        const scoreGap = Math.max(0, bestScore - e.score);

        if (rankGap > 8) continue;
        if (tierGap >= 2) continue;
        if (tierGap === 1 && (rankGap > 2 || scoreGap > 2.0)) continue;
        if (rankGap > 5 && scoreGap > 1.0) continue;
        if (rankGap > 3 && scoreGap > 1.75) continue;
        if (round === 1 && rankGap > 4) continue;
        if (round === 1 && scoreGap > 10) continue;
        if (scoreGap >= 20) continue;

        const rankWeight = Math.exp(-Math.pow(rankGap / 2.0, 1.38));
        const scoreWeight = Math.exp(-Math.pow(scoreGap / 3.4, 2.0));
        let weight = Math.pow(rankWeight, 0.72) * Math.pow(scoreWeight, 0.28);
        if (tierGap === 1) {
          weight *= 0.012;
          if (round === 1) weight *= 0.25;
        }
        if (qbFormat === "SUPERFLEX" && e.p.position === "QB") weight *= 1.24;
        if (qbFormat === "1QB" && e.p.position === "QB") weight *= 0.84;
        if (teFormat === "TEP" && e.p.position === "TE") weight *= 1.08;
        weight = Math.max(weight, 0.000001);
        weights[k] = weight;
        total += weight;
      }
    }

    if (total <= 0) {
      // Engine fallback: best remaining by rank.
      let fallback = -1;
      let fallbackRank = Infinity;
      for (let k = 0; k < available.length; k++) {
        const r = entries[available[k]!]!.rank;
        if (r < fallbackRank) {
          fallbackRank = r;
          fallback = k;
        }
      }
      if (fallback < 0) throw new Error("No available prospects to pick from.");
      return available[fallback]!;
    }

    let cursor = random() * total;
    let last = -1;
    for (let k = 0; k < available.length; k++) {
      if (weights[k]! <= 0) continue;
      last = k;
      cursor -= weights[k]!;
      if (cursor <= 0) return available[k]!;
    }
    return available[last]!;
  }

  return { pick, entries };
}

export interface SimUserPick {
  round: number;
  /** Whose finish decides the slot (the original owner). */
  originalRosterId: number;
}

export interface DraftSimInput {
  pool: Prospect[];
  rosterIds: number[];
  rounds: number;
  qbFormat: MockQBFormat;
  teFormat: MockTEFormat;
  userPicks: SimUserPick[];
  /** rosterId -> slot when the order is known or projected. Absent:
   *  every simulated draft draws a random order, so the odds average
   *  over every slot the pick could land in. */
  slots?: Map<number, number>;
  /** At their own pick, the user takes the best player at this position
   *  when he's in the same tier as the best player available and ranked
   *  close enough to the pick (see reachLimit); otherwise the best player
   *  available. */
  needPosition?: Position;
  sims: number;
  random?: () => number;
}

export interface DraftSimResult {
  sims: number;
  teams: number;
  totalPicks: number;
  /** One entry per user pick, in draft order: how many sims each
   *  prospect id was still available when that pick came up. */
  perPick: { round: number; originalRosterId: number; slot: number | null; available: Map<string, number> }[];
  /** Overall pick numbers where each prospect was taken (by anyone). */
  draftedAt: Map<string, number[]>;
  /** Sims in which each prospect was never taken. */
  undrafted: Map<string, number>;
  /** Class rank in this format (1 = top of the board). */
  ranks: Map<string, number>;
}

/**
 * The lowest class rank still worth taking at an overall pick: a
 * few spots past the pick, never a player the rest of the league
 * would leave for rounds. Keeps "fills a need" from turning into a
 * huge reach (a Flex QB at 1.02).
 */
export function reachLimit(overallPick: number, teams: number): number {
  return overallPick + Math.max(3, Math.round(teams / 2));
}

export function simulateRookieDrafts(input: DraftSimInput): DraftSimResult {
  const { pool, rosterIds, rounds, qbFormat, teFormat, sims, needPosition } = input;
  const random = input.random ?? Math.random;
  const teams = rosterIds.length;
  const totalPicks = teams * rounds;
  const ddRankMap = buildRanksWithinCollection(pool, mockLeagueFormat(qbFormat, teFormat));
  const picker = createDDPicker(pool, teams, qbFormat, teFormat, ddRankMap);

  const orderedUserPicks = [...input.userPicks].sort((a, b) => {
    if (a.round !== b.round) return a.round - b.round;
    const sa = input.slots?.get(a.originalRosterId) ?? 0;
    const sb = input.slots?.get(b.originalRosterId) ?? 0;
    return sa - sb;
  });
  const perPick = orderedUserPicks.map((u) => ({
    round: u.round,
    originalRosterId: u.originalRosterId,
    slot: input.slots?.get(u.originalRosterId) ?? null,
    available: new Map<string, number>(),
  }));
  const draftedAt = new Map<string, number[]>();
  const undrafted = new Map<string, number>();

  for (let s = 0; s < sims; s++) {
    let slots = input.slots;
    if (!slots) {
      const order = [...rosterIds];
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [order[i], order[j]] = [order[j]!, order[i]!];
      }
      slots = new Map(order.map((id, i) => [id, i + 1]));
    }

    // overall pick number -> index into perPick
    const userAt = new Map<number, number>();
    perPick.forEach((u, idx) => {
      const slot = slots!.get(u.originalRosterId);
      if (slot !== undefined) userAt.set((u.round - 1) * teams + slot, idx);
    });

    let available = pool.map((_, i) => i);
    for (let overall = 1; overall <= totalPicks && available.length > 0; overall++) {
      let chosen: number;
      const userIdx = userAt.get(overall);
      if (userIdx !== undefined) {
        // The user takes the best player on the board, or the best player at
        // their need when he's in the same tier (never a tier drop for need).
        const counts = perPick[userIdx]!.available;
        let bestOverall = -1;
        for (const i of available) {
          const e = picker.entries[i]!;
          counts.set(e.p.id, (counts.get(e.p.id) ?? 0) + 1);
          if (e.score !== undefined && (bestOverall < 0 || e.rank < picker.entries[bestOverall]!.rank)) bestOverall = i;
        }
        let bestAtNeed = -1;
        if (needPosition && bestOverall >= 0) {
          const topTier = picker.entries[bestOverall]!.tierIndex;
          for (const i of available) {
            const e = picker.entries[i]!;
            if (e.p.position !== needPosition || e.score === undefined || e.tierIndex > topTier || e.rank > reachLimit(overall, teams)) continue;
            if (bestAtNeed < 0 || e.rank < picker.entries[bestAtNeed]!.rank) bestAtNeed = i;
          }
        }
        chosen = bestAtNeed >= 0 ? bestAtNeed : bestOverall >= 0 ? bestOverall : picker.pick(available, overall, random);
      } else {
        chosen = picker.pick(available, overall, random);
      }
      const id = picker.entries[chosen]!.p.id;
      const list = draftedAt.get(id);
      if (list) list.push(overall);
      else draftedAt.set(id, [overall]);
      available = available.filter((i) => i !== chosen);
    }
    for (const i of available) {
      const id = picker.entries[i]!.p.id;
      undrafted.set(id, (undrafted.get(id) ?? 0) + 1);
    }
  }

  return { sims, teams, totalPicks, perPick, draftedAt, undrafted, ranks: ddRankMap };
}

/** "2.10" style label for an overall pick number. */
export function pickLabel(overall: number, teams: number): string {
  const round = Math.floor((overall - 1) / teams) + 1;
  const slot = ((overall - 1) % teams) + 1;
  return `${round}.${String(slot).padStart(2, "0")}`;
}
