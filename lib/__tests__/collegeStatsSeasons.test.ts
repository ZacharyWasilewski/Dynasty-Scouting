import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const calls: { sql: string; params?: unknown[] }[] = [];
vi.mock("@/lib/db", () => ({
  query: vi.fn(async (sql: string, params?: unknown[]) => {
    calls.push({ sql, params });
    return [];
  }),
}));

import { seasonsFitClass, sweepPlayer } from "@/lib/collegeStats";

const DEC_2026 = new Date(2026, 11, 10);

describe("seasonsFitClass", () => {
  it("rejects a same-name record from another era", () => {
    expect(seasonsFitClass([2018], "2023", DEC_2026)).toBe(false);
  });
  it("accepts a transfer whose last season is the year before his class", () => {
    expect(seasonsFitClass([2020, 2021, 2022], "2023", DEC_2026)).toBe(true);
  });
  it("allows the usual two-year gap for injured or dismissed players", () => {
    expect(seasonsFitClass([2019, 2020], "2023", DEC_2026)).toBe(true);
    expect(seasonsFitClass([2019], "2023", DEC_2026)).toBe(false);
  });
  it("rejects college seasons after the draft class", () => {
    expect(seasonsFitClass([2021, 2023], "2023", DEC_2026)).toBe(false);
  });
  it("measures future classes from the latest season played", () => {
    expect(seasonsFitClass([2025, 2026], "2027", DEC_2026)).toBe(true);
    expect(seasonsFitClass([2026], "2030", DEC_2026)).toBe(true);
    expect(seasonsFitClass([2023], "2029", DEC_2026)).toBe(false);
    // Before the season starts, last season is the latest one played.
    expect(seasonsFitClass([2025], "2029", new Date(2026, 4, 1))).toBe(true);
  });
  it("never blocks when the class is unknown", () => {
    expect(seasonsFitClass([2010], undefined, DEC_2026)).toBe(true);
    expect(seasonsFitClass([2010], "", DEC_2026)).toBe(true);
  });
});

/* Zach Evans (RB, TCU then Ole Miss, 2023 class): ESPN also has a different "Zach Evans"
   college record listed at Ole Miss whose only season is 2018. */
const rushing = (rows: [number, string, string, number, number][]) => ({
  categories: [{
    name: "rushing",
    labels: ["GP", "CAR", "YDS", "AVG", "TD"],
    names: ["gamesPlayed", "rushingAttempts", "rushingYards", "yardsPerRushAttempt", "rushingTouchdowns"],
    statistics: rows.map(([year, teamId, slug, att, yds]) => ({ season: { year }, teamId, teamSlug: slug, stats: ["10", String(att), String(yds), "6.0", "1"] })),
  }],
});

function espn(url: string): unknown {
  if (url.includes("/search")) {
    return { results: [{ contents: [
      { displayName: "Zach Evans", uid: "s:20~l:23~a:4034337", position: "RB", subtitle: "Ole Miss Rebels", sport: "football" },
      { displayName: "Zach Evans", uid: "s:20~l:28~a:4685035", position: "RB", subtitle: "Los Angeles Rams", sport: "football" },
    ] }] };
  }
  if (url.includes("/nfl/athletes/4685035/stats")) return rushing([[2020, "2628", "tcu-horned-frogs", 54, 415], [2021, "2628", "tcu-horned-frogs", 92, 648], [2022, "145", "ole-miss-rebels", 144, 936]]);
  if (url.includes("/nfl/athletes/4685035")) return { athlete: { college: { name: "Ole Miss" }, draft: { year: 2023 } } };
  if (url.includes("/college-football/athletes/4034337/stats")) return rushing([[2018, "145", "ole-miss-rebels", 2, 9]]);
  return {};
}

describe("sweepPlayer season check", () => {
  beforeEach(() => {
    calls.length = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(espn(url)), { status: 200 })));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("skips the 2018 namesake and stores the real TCU / Ole Miss seasons", async () => {
    const outcome = await sweepPlayer({ id: "zach-evans-2023", name: "Zach Evans", position: "RB", school: "MISS", draftClass: "2023" });
    expect(outcome).toBe("found");
    const stored = calls.filter((c) => c.sql.includes("INSERT INTO college_stats ")).map((c) => c.params?.[1]);
    expect(stored).toEqual([2020, 2021, 2022]);
    const sweep = calls.find((c) => c.sql.includes("INSERT INTO college_stats_sweep"));
    expect(sweep?.params?.[1]).toBe("4685035");
  }, 20_000);
});
