import { describe, expect, it } from "vitest";
import { computeMarketGaps } from "@/lib/marketGap";
import type { Prospect } from "@/types/prospect";

const mk = (i: number, score: number): Prospect => ({ id: `p${i}`, name: `Player ${i}`, draftClass: "2026", position: "WR" } as unknown as Prospect);

describe("computeMarketGaps", () => {
  it("is positive when DD ranks a player above the market", () => {
    const ps = Array.from({ length: 10 }, (_, i) => mk(i, 100 - i));
    const scores: Record<string, number> = Object.fromEntries(ps.map((p, i) => [p.id, 100 - i]));
    const market: Record<string, { sourceRank: number }> = {};
    ps.forEach((p, i) => { market[p.name.toLowerCase()] = { sourceRank: i + 1 }; });
    market["player 5"] = { sourceRank: 50 }; // market far lower on DD's 6th
    const gaps = computeMarketGaps(ps, market, (p) => scores[p.id]);
    expect(gaps.get("p5")?.gap).toBe(4); // market rank 10, DD rank 6
    expect(gaps.get("p9")?.gap).toBe(-1);
  });
  it("skips classes with too few matched players", () => {
    const ps = Array.from({ length: 4 }, (_, i) => mk(i, 90 - i));
    const market = Object.fromEntries(ps.map((p, i) => [p.name.toLowerCase(), { sourceRank: i + 1 }]));
    expect(computeMarketGaps(ps, market, () => 80).size).toBe(0);
  });
});

import { simulateAvailability, getSelectionWeight } from "@/lib/mockDraft";
describe("mixed engine and availability", () => {
  const pool = Array.from({ length: 12 }, (_, i) => ({ id: `q${i}`, name: `Q ${i}`, position: "WR", draftClass: "2026", rank: i + 1, ddScoreSuperflex: 90 - i * 2, tierSuperflex: i < 3 ? "Blue Chip" : "Starter" } as unknown as Prospect));
  const settings = { teams: 12 as const, qbFormat: "SUPERFLEX" as const, teFormat: "STANDARD" as const, slot: 6, engine: "BLEND" as const, pickTimer: "UNTIMED" as const };
  it("BLEND weight is the mean of the DD and market weights", () => {
    const community = new Map(pool.map((p, i) => [p.name.toLowerCase(), { rank: i + 1, sourceRank: i + 1, value: 9000 - i * 300, tier: 1 }]));
    const ddRank = new Map(pool.map((p, i) => [p.id, i + 1]));
    const w = (engine: "DD" | "COMMUNITY" | "BLEND") => getSelectionWeight(pool[1] as Prospect, pool, { ...settings, engine }, community, 1, ddRank);
    expect(w("BLEND")).toBeCloseTo(0.5 * w("DD") + 0.5 * w("COMMUNITY"), 10);
  });
  it("returns probabilities between 0 and 1 and later players last longer", () => {
    const ddRank = new Map(pool.map((p, i) => [p.id, i + 1]));
    const out = simulateAvailability({ available: pool, settings: { ...settings, engine: "DD" }, ddRankMap: ddRank, currentOverall: 1, userPickNumbers: new Set([6]), isUserTurn: false, maxOverall: 48, runs: 200, rng: (() => { let s = 1; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })() });
    expect(out?.targetOverall).toBe(6);
    expect(out?.picksBetween).toBe(5);
    const prob = (id: string) => out?.estimates.find((e) => e.playerId === id)?.probability ?? -1;
    expect(prob("q0")).toBeLessThan(prob("q10"));
    expect(prob("q11")).toBeLessThanOrEqual(1);
  });
});
