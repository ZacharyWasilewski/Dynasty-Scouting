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
    expect(DD_SCORE_CEILING).toBe(105.64);
    expect(ELITE_MIN).toBe(90);
    expect(a.ddScore1QB!).toBeLessThan(101);
    expect(a.tier1QB).toBe("Elite");
  });
});

import { applyScoreScale, scaleProspectToSheet, SCORE_SCALE } from "../scoreScale";
import { displayFormatAdjustment, formatAdjustment } from "../formatAdjustment";

describe("whole-site score scale", () => {
  const p = {
    id: "x", name: "X", position: "QB", rawScore: 90, preDraftScore: 80, positionalScore: 70, opportunityScore: 60,
    grade: { film: 50, production: 60, measurables: 70, overall: 80 }, ddScore1QB: 55,
  } as unknown as Prospect;
  it("uses the true total where the sheet capped a score, and converts back to a capped clone", () => {
    const q = { id: "c", name: "C", position: "WR", rawScore: 100, rawScoreUncapped: 105.54, preDraftScore: 100, preDraftScoreUncapped: 105.64,
      positionalScore: 100, positionalScoreUncapped: 104.23, opportunityScore: 100, grade: { film: 100, production: 100, measurables: 100, overall: 100 } } as unknown as Prospect;
    applyScoreScale([q]);
    expect(q.rawScore).toBeCloseTo(105.54 * SCORE_SCALE, 8);
    expect(q.preDraftScore).toBeCloseTo(100, 8); // the ceiling player reads exactly 100
    expect(q.positionalScore).toBeCloseTo(104.23 * SCORE_SCALE, 8);
    expect(q.grade!.overall).toBeCloseTo(104.23 * SCORE_SCALE, 8);
    const back = scaleProspectToSheet(q);
    expect(back.positionalScore).toBe(100);
    expect(back.positionalScoreUncapped).toBeCloseTo(104.23, 8);
    expect(back.grade!.overall).toBe(100);
    expect(back.opportunityScore).toBeCloseTo(100, 8);
  });
  it("scales stage scores, leaves DD alone, and round-trips", () => {
    const q = { ...p, grade: { ...p.grade! } } as Prospect;
    applyScoreScale([q]);
    expect(q.preDraftScore).toBeCloseTo(80 * SCORE_SCALE, 8);
    expect(q.grade!.overall).toBeCloseTo(80 * SCORE_SCALE, 8);
    expect(q.ddScore1QB).toBe(55);
    const back = scaleProspectToSheet(q);
    expect(back.preDraftScore).toBeCloseTo(80, 8);
    expect(back.grade!.film).toBeCloseTo(50, 8);
    expect(q.preDraftScore).toBeCloseTo(80 * SCORE_SCALE, 8); // original untouched
  });
  it("scales the QB/TE format adjustment too", () => {
    expect(displayFormatAdjustment("QB", "SUPERFLEX")).toBeCloseTo(formatAdjustment("QB", "SUPERFLEX") * SCORE_SCALE, 8);
  });
});
