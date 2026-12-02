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

import { applyScoreScale, scaleProspectToSheet, stageScale, STAGE_CEILING } from "../scoreScale";
import { displayFormatAdjustment, formatAdjustment } from "../formatAdjustment";

describe("per-stage score scale", () => {
  it("each stage's best player reads exactly 100, using the true total where the sheet capped it", () => {
    const q = { id: "c", name: "C", position: "WR", rawScore: 100, rawScoreUncapped: STAGE_CEILING.raw, preDraftScore: 100, preDraftScoreUncapped: STAGE_CEILING.preDraft,
      positionalScore: 100, positionalScoreUncapped: STAGE_CEILING.positional, opportunityScore: 100, opportunityScoreUncapped: STAGE_CEILING.opportunity,
      grade: { film: 100, production: 100, measurables: 100, overall: 100 } } as unknown as Prospect;
    applyScoreScale([q]);
    for (const v of [q.rawScore, q.preDraftScore, q.positionalScore, q.opportunityScore, q.grade!.film, q.grade!.production, q.grade!.measurables, q.grade!.overall]) {
      expect(v).toBeCloseTo(100, 8);
    }
  });
  it("different stages use different factors", () => {
    expect(stageScale("raw")).not.toBe(stageScale("positional"));
    const q = { id: "x", name: "X", position: "WR", rawScore: 80, preDraftScore: 80, positionalScore: 80, opportunityScore: 80 } as unknown as Prospect;
    applyScoreScale([q]);
    expect(q.rawScore).toBeCloseTo(80 * stageScale("raw"), 8);
    expect(q.positionalScore).toBeCloseTo(80 * stageScale("positional"), 8);
    expect(q.rawScore).not.toBeCloseTo(q.positionalScore!, 3);
  });
  it("converts back to a capped sheet-unit clone with the true totals carried separately", () => {
    const q = { id: "c", name: "C", position: "WR", positionalScore: 100, positionalScoreUncapped: 104.23, rawScore: 90,
      grade: { film: 90, production: 90, measurables: 90, overall: 100 } } as unknown as Prospect;
    applyScoreScale([q]);
    const back = scaleProspectToSheet(q);
    expect(back.positionalScore).toBe(100);
    expect(back.positionalScoreUncapped).toBeCloseTo(104.23, 8);
    expect(back.grade!.overall).toBe(100);
    expect(back.rawScore).toBeCloseTo(90, 8);
    expect(q.positionalScore).toBeCloseTo(100, 8); // original untouched
  });
  it("scales the QB/TE point adjustment with the stage it is applied to", () => {
    expect(displayFormatAdjustment("QB", "SUPERFLEX", "raw")).toBeCloseTo(formatAdjustment("QB", "SUPERFLEX") * stageScale("raw"), 8);
    expect(displayFormatAdjustment("QB", "SUPERFLEX", "positional")).toBeCloseTo(formatAdjustment("QB", "SUPERFLEX") * stageScale("positional"), 8);
  });
});
