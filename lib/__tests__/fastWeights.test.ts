import { describe, it, expect } from "vitest";
import type { Prospect } from "@/types/prospect";
import {
  createWeigher,
  getSelectionWeight,
  getRankForFormat,
  simulateAvailability,
  normalizePlayerName,
  mockLeagueFormat,
  type CommunityPlayer,
  type MockSettings,
  type MockEngine,
  type MockQBFormat,
  type MockTEFormat,
} from "@/lib/mockDraft";
import { buildRanksWithinCollection } from "@/lib/ddScore";

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const POS = ["QB", "RB", "WR", "TE"] as const;

function setup(seed: number) {
  const r = seeded(seed);
  const pool = Array.from({ length: 90 }, (_, i) => ({
    id: `p${i}`,
    name: `Player ${i}`,
    position: POS[Math.floor(r() * 4)],
    preDraftScore: Math.round((96 - i * 0.7 + (r() - 0.5) * 6) * 10) / 10,
    hasDraftData: false,
    draftClass: "2027",
  })) as unknown as Prospect[];
  // Market board: most players, shuffled a bit, some missing, some without value.
  const community = new Map<string, CommunityPlayer>();
  const order = [...pool].sort(() => r() - 0.5).filter(() => r() > 0.15);
  order.forEach((p, i) => {
    const pct = ((order.length - i) / order.length) * 100;
    community.set(normalizePlayerName(p.name), {
      rank: i + 1,
      value: r() > 0.1 ? Math.round(9000 - i * 90 + (r() - 0.5) * 400) : undefined,
      tier: pct >= 95 ? 1 : pct >= 85 ? 2 : pct >= 75 ? 3 : pct >= 62.5 ? 4 : pct >= 50 ? 5 : 6,
    });
  });
  return { pool, community };
}

const ENGINES: MockEngine[] = ["DD", "COMMUNITY", "BLEND"];
const FORMATS: [MockQBFormat, MockTEFormat][] = [["1QB", "STANDARD"], ["SUPERFLEX", "TEP"]];

describe("createWeigher", () => {
  for (const engine of ENGINES) {
    for (const [qb, te] of FORMATS) {
      it(`matches getSelectionWeight exactly (${engine}, ${qb}, ${te})`, () => {
        const { pool, community } = setup(engine.length + qb.length);
        const ddRankMap = buildRanksWithinCollection(pool, mockLeagueFormat(qb, te));
        const settings: MockSettings = { teams: 12, qbFormat: qb, teFormat: te, slot: 1, engine, pickTimer: "UNTIMED" };
        const weigher = createWeigher(pool, settings, community, ddRankMap);
        const r = seeded(9);
        let available = [...pool];
        for (let overall = 1; overall <= 40; overall++) {
          const fast = weigher.weights(available, overall);
          const slow = available.map((p) => getSelectionWeight(p, available, settings, community, overall, ddRankMap));
          expect(fast).toEqual(slow);
          // Remove a random player to vary the board.
          available = available.filter((_, i) => i !== Math.floor(r() * available.length));
        }
      });
    }
  }
});

describe("simulateAvailability", () => {
  // The pre-optimization implementation, kept here as the reference.
  function reference(args: Parameters<typeof simulateAvailability>[0]) {
    const { available, settings, community, ddRankMap, currentOverall, userPickNumbers, isUserTurn, maxOverall } = args;
    const runs = args.runs ?? 300;
    const rng = args.rng ?? Math.random;
    const upcoming = [...userPickNumbers].filter((n) => n > currentOverall && n <= maxOverall).sort((a, b) => a - b);
    const targetOverall = isUserTurn ? upcoming[0] : [...userPickNumbers].filter((n) => n >= currentOverall && n <= maxOverall).sort((a, b) => a - b)[0];
    if (!targetOverall || available.length === 0) return null;
    const rankOf = (p: Prospect) => ddRankMap?.get(p.id) ?? getRankForFormat(p, settings.qbFormat, settings.teFormat) ?? 999999;
    let pool = available;
    if (isUserTurn) {
      const best = [...available].sort((a, b) => rankOf(a) - rankOf(b))[0];
      if (best) pool = available.filter((p) => p.id !== best.id);
    }
    const startOverall = isUserTurn ? currentOverall + 1 : currentOverall;
    const stillThere = new Map<string, number>(pool.map((p) => [p.id, 0]));
    const pickOnce = (list: Prospect[], overall: number) => {
      const weighted = list.map((p) => ({ p, w: getSelectionWeight(p, list, settings, community, overall, ddRankMap) })).filter((x) => x.w > 0);
      if (!weighted.length) return [...list].sort((a, b) => rankOf(a) - rankOf(b))[0];
      const total = weighted.reduce((sum, x) => sum + x.w, 0);
      let r = rng() * total;
      for (const x of weighted) { r -= x.w; if (r <= 0) return x.p; }
      return weighted[weighted.length - 1]?.p;
    };
    for (let i = 0; i < runs; i++) {
      let remaining = pool;
      for (let o = startOverall; o < targetOverall && remaining.length > 0; o++) {
        if (userPickNumbers.has(o)) continue;
        const choice = pickOnce(remaining, o);
        if (!choice) break;
        remaining = remaining.filter((p) => p.id !== choice.id);
      }
      for (const p of remaining) stillThere.set(p.id, (stillThere.get(p.id) ?? 0) + 1);
    }
    return pool.map((p) => ({ playerId: p.id, probability: (stillThere.get(p.id) ?? 0) / runs }));
  }

  for (const engine of ENGINES) {
    it(`gives exactly the same estimates as before (${engine})`, () => {
      const { pool, community } = setup(3);
      const ddRankMap = buildRanksWithinCollection(pool, "1QB");
      const settings: MockSettings = { teams: 12, qbFormat: "1QB", teFormat: "STANDARD", slot: 5, engine, pickTimer: "UNTIMED" };
      const args = { available: pool, settings, community, ddRankMap, currentOverall: 5, userPickNumbers: new Set([5, 20, 29, 44]), isUserTurn: true, maxOverall: 48, runs: 60 };
      const fast = simulateAvailability({ ...args, rng: seeded(77) })!;
      const slow = reference({ ...args, rng: seeded(77) })!;
      expect(fast.estimates).toEqual(slow);
    });
  }

  it("runs 300 estimates on a full class quickly", () => {
    const { pool, community } = setup(5);
    const big = [...pool, ...pool.map((p) => ({ ...p, id: `${p.id}b`, name: `${p.name} B` }))];
    const ddRankMap = buildRanksWithinCollection(big, "1QB");
    const settings: MockSettings = { teams: 12, qbFormat: "1QB", teFormat: "STANDARD", slot: 1, engine: "BLEND", pickTimer: "UNTIMED" };
    const t = Date.now();
    simulateAvailability({ available: big, settings, community, ddRankMap, currentOverall: 1, userPickNumbers: new Set([1, 24]), isUserTurn: true, maxOverall: 48 });
    expect(Date.now() - t).toBeLessThan(1500);
  });
});
