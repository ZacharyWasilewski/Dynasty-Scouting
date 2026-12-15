import { describe, expect, it } from "vitest";
import type { Prospect } from "@/types/prospect";
import { canonicalSchool, schoolCodes, schoolDisplayName } from "@/lib/schoolMapping";
import { compareSchools, completeClasses, computeSchoolStats, finalOutcome } from "@/lib/schoolStats";
import type { LeagueFormatSelection } from "@/lib/analytics";

const SF: LeagueFormatSelection = { qbFormat: "SF", tepFormat: "STANDARD" };
const ONE_QB: LeagueFormatSelection = { qbFormat: "1QB", tepFormat: "STANDARD" };
let n = 0;
const P = (extra: Partial<Prospect>): Prospect =>
  ({ id: `p${++n}`, name: `Player ${n}`, position: "WR", hasDraftData: true, draftClass: "2015", school: "BAMA", ...extra } as Prospect);
const filters = (over: Partial<Parameters<typeof computeSchoolStats>[1]> = {}) => ({ selection: SF, position: "ALL" as const, fromClass: "2010", toClass: "2026", ...over });

describe("schoolMapping", () => {
  it("groups alias codes under one school and names it", () => {
    expect(canonicalSchool("WF")).toBe("WAKE");
    expect(canonicalSchool(" wake ")).toBe("WAKE");
    expect(canonicalSchool("LTU")).toBe("LA TECH");
    expect(canonicalSchool("MON")).toBe(canonicalSchool("MONT"));
    expect(canonicalSchool("SIU")).toBe(canonicalSchool("S ILL"));
    expect(schoolCodes("WAKE").sort()).toEqual(["WAKE", "WF"]);
    expect(schoolDisplayName("BAMA")).toBe("Alabama");
    expect(schoolDisplayName("LSU")).toBe("LSU");
    expect(schoolDisplayName("MON")).toBe("Montana");
    expect(schoolDisplayName("MON ST.")).toBe("Montana State");
    expect(schoolDisplayName("MONM")).toBe("Monmouth");
    expect(schoolDisplayName("SIU")).toBe("Southern Illinois");
    expect(schoolDisplayName("CC")).toBe("Coastal Carolina");
    expect(schoolDisplayName("UTM")).toBe("UT Martin");
    expect(schoolDisplayName("GERMANY")).toBe("Germany");
    expect(schoolDisplayName("ZZZ")).toBe("ZZZ");
  });
});

describe("finalOutcome and completeClasses", () => {
  it("treats hits as final, open-window misses as unresolved, Role Players as neither", () => {
    expect(finalOutcome(P({ hitMiss: "HIT", finish: "Stud" }))).toBe("hit");
    expect(finalOutcome(P({ hitMiss: "MISS", finish: "BUST" }))).toBe("miss");
    expect(finalOutcome(P({ hitMiss: "MISS", finish: "BUST (2)" }))).toBeUndefined();
    expect(finalOutcome(P({ finish: "BUST (2)" }))).toBeUndefined();
    expect(finalOutcome(P({ hitMiss: "MISS", finish: "Bench", outcomePending: true }))).toBeUndefined();
    expect(finalOutcome(P({ finish: "RP" }))).toBe("neither");
    expect(finalOutcome(P({ finish: "RP (1)" }))).toBeUndefined();
    expect(finalOutcome(P({ hasDraftData: false, hitMiss: "HIT" }))).toBeUndefined();
  });

  it("only counts classes where every drafted player is final", () => {
    const ps = [
      P({ draftClass: "2015", hitMiss: "HIT", finish: "Stud" }),
      P({ draftClass: "2015", finish: "RP" }),
      P({ draftClass: "2024", hitMiss: "HIT", finish: "SuperStar" }),
      P({ draftClass: "2024", finish: "BUST (2)" }),
      P({ draftClass: "2027", hasDraftData: false }),
    ];
    expect([...completeClasses(ps)]).toEqual(["2015"]);
  });
});

describe("computeSchoolStats", () => {
  const ps = [
    P({ school: "BAMA", draftClass: "2015", hitMiss: "HIT", finish: "SuperStar", ddScoreSuperflex: 84.8, ddScore1QB: 84.8, ddHitProbability: 0.6 }),
    P({ school: "BAMA", draftClass: "2015", hitMiss: "HIT", finish: "SuperStar", ddScoreSuperflex: 90.2, ddScore1QB: 70, position: "QB", ddHitProbability: 0.7 }),
    P({ school: "BAMA", draftClass: "2015", hitMiss: "MISS", finish: "BUST", ddScoreSuperflex: 95, ddScore1QB: 95, ddHitProbability: 0.8 }),
    P({ school: "BAMA", draftClass: "2015", finish: "RP", ddScoreSuperflex: 61, ddScore1QB: 61 }),
    P({ school: "BAMA", draftClass: "2024", hitMiss: "HIT", finish: "Stud", ddScoreSuperflex: 79.99, ddScore1QB: 79.99 }),
    P({ school: "BAMA", draftClass: "2024", finish: "BUST (1)", ddScoreSuperflex: 80, ddScore1QB: 80 }),
    P({ school: "BAMA", draftClass: "2027", hasDraftData: false, preDraftScore: 99 }),
    P({ school: "WF", draftClass: "2015", hitMiss: "HIT", finish: "1YS", ddScoreSuperflex: 70, ddScore1QB: 70 }),
    P({ school: "WAKE", draftClass: "2015", hitMiss: "MISS", finish: "Bench", ddScoreSuperflex: 50, ddScore1QB: 50 }),
  ];
  const rows = computeSchoolStats(ps, filters());
  const bama = rows.find((r) => r.code === "BAMA")!;
  const wake = rows.find((r) => r.code === "WAKE")!;

  it("counts score thresholds cumulatively on raw DD Score for drafted players only", () => {
    expect(bama.drafted).toBe(6);
    expect(bama.thresholds).toEqual({ 95: 1, 90: 2, 85: 2, 80: 4, 70: 5, 60: 6 }); // 80.0 counts as 80+, 79.99 does not
    expect(bama.allProspects).toBe(7);
  });

  it("takes results from complete classes only; Role Players are neither hit nor miss", () => {
    expect(bama.finished).toBe(4);
    expect(bama.hits).toBe(2);
    expect(bama.misses).toBe(1);
    expect(bama.hitRate).toBeCloseTo(2 / 3);
    expect(bama.outcomes).toMatchObject({ superstar: 2, bust: 1, rp: 1, stud: 0 });
    expect(bama.hitPoints).toBe(260);
    expect(bama.valueScore).toBe(77.5); // (130+130+0+50)/4, Analytics' Weighted scale
    expect(bama.expectedHits).toBeCloseTo(2.1);
    expect(bama.gradedHits).toBe(2);
  });

  it("orders best hits by outcome, then DD Score in the selected format", () => {
    const names = (sel: LeagueFormatSelection) => computeSchoolStats(ps, filters({ selection: sel })).find((r) => r.code === "BAMA")!.bestHits.map((p) => p.ddScoreSuperflex);
    expect(names(SF)).toEqual([90.2, 84.8]);
    expect(names(ONE_QB)).toEqual([84.8, 90.2]);
    expect(bama.highestGraded[0]?.ddScoreSuperflex).toBe(95);
  });

  it("merges alias codes into one school", () => {
    expect(rows.filter((r) => r.name === "Wake Forest")).toHaveLength(1);
    expect(wake).toMatchObject({ drafted: 2, hits: 1, misses: 1 });
  });

  it("respects position and class filters", () => {
    const qb = computeSchoolStats(ps, filters({ position: "QB" }));
    expect(qb.map((r) => [r.code, r.hits])).toEqual([["BAMA", 1]]);
    const recent = computeSchoolStats(ps, filters({ fromClass: "2020" })).find((r) => r.code === "BAMA")!;
    expect(recent).toMatchObject({ drafted: 2, finished: 0, hits: 0, hitRate: null });
  });

  it("ranks by hits (Standard) or hit points (Weighted), ties broken by the other, then Blue Chip+", () => {
    const a = { ...bama, name: "A", hits: 3, hitPoints: 200, thresholds: { ...bama.thresholds, 80: 1 } };
    const b = { ...bama, name: "B", hits: 2, hitPoints: 260, thresholds: { ...bama.thresholds, 80: 5 } };
    const c = { ...bama, name: "C", hits: 3, hitPoints: 200, thresholds: { ...bama.thresholds, 80: 4 } };
    expect([a, b, c].sort((x, y) => compareSchools(x, y, false)).map((r) => r.name)).toEqual(["C", "A", "B"]);
    expect([a, b, c].sort((x, y) => compareSchools(x, y, true)).map((r) => r.name)).toEqual(["B", "C", "A"]);
  });
});
