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
