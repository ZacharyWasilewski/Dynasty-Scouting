import { describe, expect, it } from "vitest";
import type { Prospect } from "@/types/prospect";
import { buildRankingsPreview, filterRankings, parseRankingsUrlState, rankingsStateKey, sortRankings, tierCountsByFormat } from "@/lib/rankingsQuery";

const P = (id: string, extra: Partial<Prospect>): Prospect => ({ id, name: id, position: "WR", ...extra } as Prospect);
const prospects: Prospect[] = [
  P("a", { hasDraftData: true, ddScoreSuperflex: 90, ddScore1QB: 88, tierSuperflex: "Elite", tier1QB: "Blue Chip", ddRankSuperflex: 1, ddRank1QB: 2, draftClass: "2022" }),
  P("b", { hasDraftData: true, ddScoreSuperflex: 70, ddScore1QB: 92, tierSuperflex: "Starter", tier1QB: "Elite", ddRankSuperflex: 2, ddRank1QB: 1, position: "QB", draftClass: "2021" }),
  P("c", { hasDraftData: false, preDraftScore: 80, draftClass: "2027" }),
  P("d", { hasDraftData: false, rawScore: 60, draftClass: "2028", position: "RB" }),
];
const get = (qs: string) => (k: string) => new URLSearchParams(qs).get(k);

describe("rankingsQuery", () => {
  it("parses the URL like the table's initial state", () => {
    expect(parseRankingsUrlState(get(""))).toMatchObject({ sortKey: "rank", sortDir: "asc", page: 1, position: "all", tier: "all", scoreType: "auto", stageFilter: "all" });
    expect(parseRankingsUrlState(get("sort=bogus&page=-3&position=K&tier=Nope"))).toMatchObject({ sortKey: "rank", page: 1, position: "all", tier: "all" });
    expect(parseRankingsUrlState(get("sort=score&dir=desc&page=3&q=al"))).toMatchObject({ sortKey: "score", sortDir: "desc", page: 3, query: "al" });
    expect(parseRankingsUrlState(get(""), true).sortKey).toBe("preDraftScore");
  });

  it("builds a per-format preview from the same filter/sort code", () => {
    const state = parseRankingsUrlState(get("sort=score&dir=desc"));
    const preview = buildRankingsPreview(prospects, state);
    expect(preview.key).toBe(rankingsStateKey(state));
    for (const format of ["1QB", "SUPERFLEX"] as const) {
      const expected = sortRankings(filterRankings(prospects, { ...state, format }), { sortKey: "score", sortDir: "desc", format, collectionRankMap: null, rawScoreRankMap: null, scoreType: "auto", marketGaps: null });
      expect(preview.byFormat[format].ids).toEqual(expected.map((p) => p.id));
      expect(preview.byFormat[format].total).toBe(4);
    }
    expect(preview.byFormat["1QB"].ids[0]).toBe("b");
    expect(preview.byFormat.SUPERFLEX.ids[0]).toBe("a");
    expect(preview.anyDrafted).toBe(true);
    expect(preview.autoDescription.mixed).toBe(true);
  });

  it("clamps the page and only ships that page's rows", () => {
    const preview = buildRankingsPreview(prospects, parseRankingsUrlState(get("page=9&position=QB")));
    expect(preview.byFormat.SUPERFLEX).toMatchObject({ page: 1, total: 1, ids: ["b"] });
    expect(preview.rows.map((p) => p.id)).toEqual(["b"]);
  });

  it("counts drafted tiers per format", () => {
    const counts = tierCountsByFormat(prospects);
    expect(counts.SUPERFLEX).toEqual({ Elite: 1, Starter: 1 });
    expect(counts["1QB"]).toEqual({ Elite: 1, "Blue Chip": 1 });
  });
});
