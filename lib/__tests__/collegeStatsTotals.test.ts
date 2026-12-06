import { describe, it, expect } from "vitest";
import { dropSeasonTotalRows, careerTotals } from "@/lib/collegeStatsModel";

describe("dropSeasonTotalRows", () => {
  it("drops the ESPN season roll-up so a season is not listed or counted twice", () => {
    const rows = [
      { season: 2016, team: "wyoming-cowboys", teamId: "2751", gp: 14, passYds: 3203 },
      { season: 2017, team: "2017 Totals", gp: 11, passYds: 1812 },
      { season: 2017, team: "wyoming-cowboys", teamId: "2751", gp: 11, passYds: 1812 },
    ];
    const out = dropSeasonTotalRows(rows);
    expect(out).toHaveLength(2);
    expect(careerTotals(out).passYds).toBe(5015);
  });
  it("keeps a totals row when it is the only row for its season", () => {
    expect(dropSeasonTotalRows([{ season: 2017, team: "2017 Totals", gp: 3 }])).toHaveLength(1);
  });
});
