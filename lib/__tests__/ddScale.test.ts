import { describe, it, expect } from "vitest";
import { applyDDScores, DD_SCORE_CEILING, ELITE_MIN } from "../ddScore";
import type { Prospect } from "@/types/prospect";

function mk(id: string, pos: "WR" | "RB", overall: number, uncapped?: number, hit?: "HIT" | "MISS"): Prospect {
  return {
    id, name: id, school: "X", position: pos, draftClass: "2020", hasDraftData: true,
    grade: { film: overall, production: overall, measurables: overall, overall },
    positionalScore: overall, positionalScoreUncapped: uncapped, hitMiss: hit,
  } as unknown as Prospect;
}

describe("DD Score scale", () => {
  const field: Prospect[] = [];
  for (let i = 0; i < 40; i++) {
    field.push(mk(`w${i}`, "WR", 40 + i, undefined, i % 3 === 0 ? "HIT" : "MISS"));
    field.push(mk(`r${i}`, "RB", 40 + i, undefined, i % 2 === 0 ? "HIT" : "MISS"));
  }
  const a = mk("cap-a", "WR", 100, 104.12);
  const b = mk("cap-b", "WR", 100, 101.5);
  const all = [...field, a, b];
  applyDDScores(all);

  it("separates players the sheet capped at the same 100", () => {
    expect(a.ddScore1QB!).toBeGreaterThan(b.ddScore1QB!);
  });
  it("is not renormalised to the live maximum", () => {
    // Removing the top player must not change anyone else's score.
    const again = [...field.map((p) => ({ ...p })), { ...b }];
    applyDDScores(again);
    expect(again.find((p) => p.id === "cap-b")!.ddScore1QB).toBeCloseTo(b.ddScore1QB!, 8);
  });
  it("reports the ceiling player at about 100 and keeps tiers on the new lines", () => {
    expect(DD_SCORE_CEILING).toBe(104.12);
    expect(ELITE_MIN).toBe(90);
    expect(a.ddScore1QB!).toBeLessThan(101);
    expect(a.tier1QB).toBe("Elite");
  });
});
