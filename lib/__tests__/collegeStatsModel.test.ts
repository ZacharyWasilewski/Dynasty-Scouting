import { describe, expect, it } from "vitest";
import { STATS_COLUMNS, careerTotals, parseAthleteStatsResponse, parseGamelogGames, parseCoreSeasonStats, statsPositionFor } from "@/lib/collegeStatsModel";

const response = {
  categories: [
    {
      name: "rushing",
      labels: ["GP", "CAR", "YDS", "AVG", "TD"],
      names: ["gamesPlayed", "rushingAttempts", "rushingYards", "yardsPerRushAttempt", "rushingTouchdowns"],
      statistics: [
        { season: { year: 2024 }, teamId: "2636", teamSlug: "utsa-roadrunners", stats: ["12", "14", "94", "6.7", "1"] },
        { season: { year: 2025 }, teamId: "2636", teamSlug: "utsa-roadrunners", stats: ["13", "125", "1,866", "6.9", "6"] },
      ],
    },
    {
      name: "receiving",
      labels: ["GP", "REC", "YDS", "AVG", "TD"],
      names: ["gamesPlayed", "receptions", "receivingYards", "yardsPerReception", "receivingTouchdowns"],
      statistics: [
        { season: { year: 2024 }, teamId: "2636", teamSlug: "utsa-roadrunners", stats: ["12", "4", "16", "4.0", "0"] },
        { season: { year: 2025 }, teamId: "2636", teamSlug: "utsa-roadrunners", stats: ["13", "19", "132", "6.9", "2"] },
      ],
    },
  ],
};

describe("parseAthleteStatsResponse", () => {
  it("merges categories into one row per season", () => {
    const rows = parseAthleteStatsResponse(response);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ season: 2024, gp: 12, rushAtt: 14, rushYds: 94, rushTd: 1, rec: 4, recYds: 16, recTd: 0 });
    expect(rows[1]).toMatchObject({ season: 2025, rushYds: 1866, rec: 19 });
  });
  it("returns nothing for an unexpected shape", () => {
    expect(parseAthleteStatsResponse(null)).toEqual([]);
    expect(parseAthleteStatsResponse({ categories: "x" })).toEqual([]);
  });
});

describe("parseCoreSeasonStats", () => {
  it("reads name/value stats and general games played", () => {
    const row = parseCoreSeasonStats(
      { splits: { categories: [
        { name: "general", stats: [{ name: "gamesPlayed", value: 11 }] },
        { name: "passing", stats: [{ name: "completions", value: 200 }, { name: "passingAttempts", value: 300 }, { name: "passingYards", value: 2500 }, { name: "passingTouchdowns", value: 20 }, { name: "interceptions", value: 5 }] },
      ] } },
      2023
    );
    expect(row).toMatchObject({ season: 2023, gp: 11, passCmp: 200, passAtt: 300, passYds: 2500, passTd: 20, int: 5 });
  });
});

describe("career totals and derived columns", () => {
  it("sums seasons and derives YPC and CMP%", () => {
    const rows = parseAthleteStatsResponse(response);
    const career = careerTotals(rows);
    expect(career).toMatchObject({ gp: 25, rushAtt: 139, rushYds: 1960, rec: 23 });
    const ypc = STATS_COLUMNS.RB.find((c) => c.key === "ypc")!;
    expect(ypc.format(ypc.value(career)!)).toBe("14.1");
    const cmp = STATS_COLUMNS.QB.find((c) => c.key === "cmpPct")!;
    expect(cmp.value({ season: 1, passCmp: 150, passAtt: 200 })).toBe(75);
    expect(cmp.value({ season: 1 })).toBeUndefined();
  });
  it("leaves a field blank when no season reports it", () => {
    expect(careerTotals([{ season: 2024, gp: 5 }]).rushYds).toBeUndefined();
  });
});

describe("layouts", () => {
  it("matches the requested column order", () => {
    expect(STATS_COLUMNS.QB.map((c) => c.label)).toEqual(["GP", "Pass Yds", "Pass TD", "INT", "CMP%", "Rush Yds", "Rush TD"]);
    expect(STATS_COLUMNS.RB.map((c) => c.label)).toEqual(["GP", "Att", "Rush Yds", "YPC", "Rush TD", "Rec", "Rec Yds", "Rec TD"]);
    expect(STATS_COLUMNS.WR.map((c) => c.label)).toEqual(["GP", "Rec", "Rec Yds", "Rec TD", "Rush Att", "Rush Yds", "Rush TD"]);
    expect(STATS_COLUMNS.TE.map((c) => c.label)).toEqual(STATS_COLUMNS.WR.map((c) => c.label));
  });
  it("maps positions", () => {
    expect(statsPositionFor("FB")).toBe("RB");
    expect(statsPositionFor("OT")).toBeNull();
  });
});

describe("parseGamelogGames", () => {
  it("counts distinct games across categories", () => {
    const json = { seasonTypes: [{ categories: [{ events: [{ eventId: "1" }, { eventId: "2" }] }, { events: [{ eventId: "2" }, { eventId: "3" }] }] }] };
    expect(parseGamelogGames(json)).toBe(3);
  });
  it("falls back to the events map and returns undefined when empty", () => {
    expect(parseGamelogGames({ events: { a: {}, b: {} } })).toBe(2);
    expect(parseGamelogGames({})).toBeUndefined();
  });
});
