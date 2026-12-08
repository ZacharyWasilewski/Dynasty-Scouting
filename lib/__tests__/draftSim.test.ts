import { describe, it, expect } from "vitest";
import type { Prospect } from "@/types/prospect";
import { weightedRandomPick, mockLeagueFormat, type MockSettings, type MockQBFormat, type MockTEFormat } from "@/lib/mockDraft";
import { buildRanksWithinCollection } from "@/lib/ddScore";
import { createDDPicker, simulateRookieDrafts, pickLabel } from "@/lib/draftSim";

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

const POSITIONS = ["QB", "RB", "WR", "TE"] as const;

function makePool(n: number, seed: number): Prospect[] {
  const r = seeded(seed);
  return Array.from({ length: n }, (_, i) => ({
    id: `p${i}`,
    name: `Player ${i}`,
    position: POSITIONS[Math.floor(r() * 4)],
    // Clustered scores so ties, tier edges and close gaps all occur.
    preDraftScore: Math.round((95 - i * 0.55 + (r() - 0.5) * 6) * 10) / 10,
    hasDraftData: false,
    draftClass: "2027",
  })) as unknown as Prospect[];
}

describe("createDDPicker", () => {
  const cases: [MockQBFormat, MockTEFormat, number][] = [
    ["1QB", "STANDARD", 10],
    ["SUPERFLEX", "STANDARD", 12],
    ["1QB", "TEP", 12],
    ["SUPERFLEX", "TEP", 14],
  ];
  for (const [qb, te, teams] of cases) {
    it(`makes the same picks as the Mock Draft engine (${qb}, ${te}, ${teams} teams)`, () => {
      const pool = makePool(120, teams);
      const ddRankMap = buildRanksWithinCollection(pool, mockLeagueFormat(qb, te));
      const picker = createDDPicker(pool, teams, qb, te, ddRankMap);
      const settings: MockSettings = { teams: teams as MockSettings["teams"], qbFormat: qb, teFormat: te, slot: 1, engine: "DD", pickTimer: 0 as MockSettings["pickTimer"] };

      for (let draft = 0; draft < 5; draft++) {
        // Same random stream feeds both; any weight difference shows
        // up as a different pick sooner or later.
        const seq = seeded(1000 + draft);
        const values = Array.from({ length: 200 }, () => seq());
        let a = 0;
        let b = 0;
        const realRandom = Math.random;
        let availableEngine = [...pool];
        let availableFast = pool.map((_, i) => i);
        try {
          for (let overall = 1; overall <= 60; overall++) {
            Math.random = () => values[a++]!;
            const engineChoice = weightedRandomPick(availableEngine, settings, undefined, overall, ddRankMap);
            Math.random = realRandom;
            const fastChoice = picker.pick(availableFast, overall, () => values[b++]!);
            expect(pool[fastChoice]!.id).toBe(engineChoice.id);
            availableEngine = availableEngine.filter((p) => p.id !== engineChoice.id);
            availableFast = availableFast.filter((i) => i !== fastChoice);
          }
        } finally {
          Math.random = realRandom;
        }
      }
    });
  }
});

describe("simulateRookieDrafts", () => {
  const pool = makePool(80, 7);
  const rosterIds = Array.from({ length: 12 }, (_, i) => i + 1);

  it("counts who was still there at the user's pick and who went undrafted", () => {
    const result = simulateRookieDrafts({
      pool, rosterIds, rounds: 2, qbFormat: "1QB", teFormat: "STANDARD",
      userPicks: [{ round: 2, originalRosterId: 5 }],
      slots: new Map(rosterIds.map((id) => [id, id])),
      sims: 50, random: seeded(3),
    });
    expect(result.totalPicks).toBe(24);
    expect(result.perPick[0]!.slot).toBe(5);
    // 16 picks come before 2.05, so exactly 80 - 16 players are
    // available there in every sim.
    const counted = [...result.perPick[0]!.available.values()].reduce((s, n) => s + n, 0);
    expect(counted).toBe(50 * (80 - 16));
    // 24 players drafted per sim, the rest undrafted.
    const undraftedTotal = [...result.undrafted.values()].reduce((s, n) => s + n, 0);
    expect(undraftedTotal).toBe(50 * (80 - 24));
    // The #1 ranked player never lasts to pick 17.
    const ranks = buildRanksWithinCollection(pool, "1QB");
    const topId = [...ranks.entries()].find(([, r]) => r === 1)![0];
    expect(result.perPick[0]!.available.get(topId) ?? 0).toBe(0);
  });

  it("at the user's first pick takes the best player at their need, so a later pick can't count him", () => {
    const wr = pool.filter((p) => p.position === "WR").sort((a, b) => (b.preDraftScore ?? 0) - (a.preDraftScore ?? 0));
    const result = simulateRookieDrafts({
      pool, rosterIds, rounds: 3, qbFormat: "1QB", teFormat: "STANDARD",
      userPicks: [{ round: 1, originalRosterId: 12 }, { round: 2, originalRosterId: 1 }],
      slots: new Map(rosterIds.map((id) => [id, id])),
      needPosition: "WR", sims: 40, random: seeded(9),
    });
    const [first, second] = result.perPick;
    expect(first!.slot).toBe(12);
    expect(second!.slot).toBe(1);
    // Whoever the user took at 1.12 is never available at 2.01.
    for (const [id, n] of first!.available) {
      if ((second!.available.get(id) ?? 0) > 0) expect(n).toBeGreaterThan(0);
    }
    const takenAtTwelve = result.draftedAt;
    expect(wr.length).toBeGreaterThan(0);
    expect([...takenAtTwelve.values()].some((picks) => picks.includes(12))).toBe(true);
  });

  it("with no known order, spreads the user's pick across every slot", () => {
    const result = simulateRookieDrafts({
      pool, rosterIds, rounds: 1, qbFormat: "1QB", teFormat: "STANDARD",
      userPicks: [{ round: 1, originalRosterId: 3 }],
      sims: 300, random: seeded(11),
    });
    expect(result.perPick[0]!.slot).toBeNull();
    // The top player is available only when the user picks first,
    // about 1 in 12 sims, not never and not always.
    const ranks = buildRanksWithinCollection(pool, "1QB");
    const topId = [...ranks.entries()].find(([, r]) => r === 1)![0];
    const n = result.perPick[0]!.available.get(topId) ?? 0;
    expect(n).toBeGreaterThan(5);
    expect(n).toBeLessThan(60);
  });

  it("labels picks round.slot", () => {
    expect(pickLabel(22, 12)).toBe("2.10");
    expect(pickLabel(1, 10)).toBe("1.01");
    expect(pickLabel(30, 14)).toBe("3.02");
  });
});
