import { describe, it, expect } from "vitest";
import type { Prospect } from "@/types/prospect";
import type { SleeperLeague, SleeperRoster, SleeperDraft, SleeperTradedPick } from "@/lib/sleeper";
import type { PositionNeed } from "@/lib/teamNeeds";
import { getScoreForFormat, getTierForFormat, TIER_ORDER } from "@/lib/mockDraft";
import { buildRanksWithinCollection } from "@/lib/ddScore";
import { reachLimit } from "@/lib/draftSim";
import { buildDraftPlan, ownedPicksForSeason, slotsForSeason, draftRounds, planPosition } from "@/lib/draftPlan";

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NOW = new Date("2026-12-08T12:00:00Z"); // active class 2027
const POS = ["QB", "RB", "WR", "TE"] as const;

function makeClass(year: string, n: number): Prospect[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `${year}-${i}`,
    name: `Player ${year} ${i}`,
    position: POS[i % 4],
    school: "STATE",
    preDraftScore: 98 - i * 0.6,
    hasDraftData: false,
    draftClass: year,
  })) as unknown as Prospect[];
}

function rosters(n: number, played = true): SleeperRoster[] {
  // Roster 1 has the worst record, so it picks first.
  return Array.from({ length: n }, (_, i) => ({
    roster_id: i + 1,
    owner_id: `u${i + 1}`,
    players: [],
    settings: played ? { wins: i, losses: 12 - i, ties: 0, fpts: 1000 + i } : { wins: 0, losses: 0, ties: 0 },
  }));
}

const league = (over: Partial<SleeperLeague> = {}): SleeperLeague => ({
  league_id: "L1", name: "Test League", season: "2026", total_rosters: 12, roster_positions: [], status: "in_season", ...over,
});

const needs: PositionNeed[] = [
  { position: "WR", rosteredCount: 8, totalValue: 1, leagueAvgValue: 2, percentile: 20, needScore: 46 },
  { position: "QB", rosteredCount: 3, totalValue: 1, leagueAvgValue: 1, percentile: 80, needScore: 0 },
];

function plan(opts: { traded?: SleeperTradedPick[]; drafts?: SleeperDraft[]; lg?: SleeperLeague; rs?: SleeperRoster[]; prospects?: Prospect[]; index?: Map<string, { name: string; position: string }> } = {}) {
  const rs = opts.rs ?? rosters(12);
  return buildDraftPlan({
    league: opts.lg ?? league(),
    rosters: rs,
    tradedPicks: opts.traded ?? [],
    drafts: opts.drafts ?? [],
    myRosterId: 10,
    teamNames: new Map(rs.map((r) => [r.roster_id, `Team ${r.roster_id}`])),
    prospects: opts.prospects ?? [...makeClass("2027", 120), ...makeClass("2028", 120)],
    needs,
    qbFormat: "1QB",
    teFormat: "STANDARD",
    sleeperIndex: opts.index ?? new Map(),
    now: NOW,
    random: seeded(5),
  });
}

describe("ownedPicksForSeason", () => {
  it("starts from your own picks and applies trades both ways", () => {
    const traded: SleeperTradedPick[] = [
      { season: "2027", round: 1, roster_id: 10, owner_id: 3 }, // traded my 1st away
      { season: "2027", round: 2, roster_id: 4, owner_id: 10 }, // got team 4's 2nd
      { season: "2028", round: 1, roster_id: 10, owner_id: 3 }, // other season, ignored
    ];
    const owned = ownedPicksForSeason(rosters(12), traded, "2027", 4, 10);
    expect(owned).toEqual([
      { round: 2, originalRosterId: 4 },
      { round: 2, originalRosterId: 10 },
      { round: 3, originalRosterId: 10 },
      { round: 4, originalRosterId: 10 },
    ]);
  });
});

describe("slotsForSeason", () => {
  it("prefers Sleeper's own draft order", () => {
    const rs = rosters(3);
    const draft: SleeperDraft = { draft_id: "d", season: "2027", draft_order: { u1: 3, u2: 1, u3: 2 } };
    const { slots, source } = slotsForSeason(league(), rs, draft, "2027");
    expect(source).toBe("sleeper");
    expect(slots?.get(2)).toBe(1);
  });
  it("uses final standings once the season is complete, current ones mid-season, nothing before games", () => {
    expect(slotsForSeason(league({ status: "complete" }), rosters(12), undefined, "2027").source).toBe("final");
    expect(slotsForSeason(league(), rosters(12), undefined, "2027").source).toBe("current");
    expect(slotsForSeason(league(), rosters(12, false), undefined, "2027").source).toBe("unknown");
    expect(slotsForSeason(league(), rosters(12), undefined, "2028").source).toBe("unknown");
  });
  it("reads the draft length from Sleeper, defaulting to 4", () => {
    expect(draftRounds(league(), { draft_id: "d", season: "2027", settings: { rounds: 3 } })).toBe(3);
    expect(draftRounds(league({ settings: { draft_rounds: 5 } }), undefined)).toBe(5);
    expect(draftRounds(league(), undefined)).toBe(4);
  });
});

describe("buildDraftPlan", () => {
  it("targets the lightest position", () => {
    expect(planPosition(needs)).toBe("WR");
  });

  it("without a 1st, never recommends a player who's gone before the user's first pick", () => {
    const traded: SleeperTradedPick[] = [{ season: "2027", round: 1, roster_id: 10, owner_id: 3 }];
    const p = plan({ traded })!;
    expect(p.season).toBe("2027");
    expect(p.hasFirst).toBe(false);
    expect(p.slotSource).toBe("current");
    expect(p.picks.map((x) => x.label)).toEqual(["2.10", "3.10", "4.10"]);
    expect(p.picks[0]!.bestBet).not.toBeNull();
    expect(p.picks[0]!.bestBet!.availablePct).toBeGreaterThanOrEqual(30);
    expect(p.picks[0]!.bestBet!.position).toBe("WR");
    // The top WR is gone by 2.10, so he's never offered there.
    expect(p.picks[0]!.bestBet!.name).not.toBe("Player 2027 2");
    expect(p.picks[0]!.others.map((o) => o.name)).not.toContain("Player 2027 2");
    // A best bet is never repeated at a later pick.
    const bets = p.picks.map((x) => x.bestBet?.id).filter(Boolean);
    expect(new Set(bets).size).toBe(bets.length);
    // ...and an earlier pick's best bet is never offered at a later pick.
    p.picks.forEach((pick, i) => {
      const earlier = p.picks.slice(0, i).map((x) => x.bestBet?.id).filter(Boolean);
      for (const o of pick.others) expect(earlier).not.toContain(o.id);
    });
    expect(p.tradeTargets).toEqual([]);
  });

  it("names the team an acquired pick came from", () => {
    const traded: SleeperTradedPick[] = [{ season: "2027", round: 1, roster_id: 2, owner_id: 10 }];
    const p = plan({ traded })!;
    expect(p.picks[0]!.label).toBe("1.02");
    expect(p.picks[0]!.via).toBe("Team 2");
    expect(p.hasFirst).toBe(true);
  });

  it("falls through to 2028 when every 2027 pick is gone", () => {
    const traded: SleeperTradedPick[] = [1, 2, 3, 4].map((round) => ({ season: "2027", round, roster_id: 10, owner_id: 3 }));
    const p = plan({ traded })!;
    expect(p.season).toBe("2028");
    expect(p.noPicksIn).toEqual(["2027"]);
    expect(p.slotSource).toBe("unknown");
    expect(p.picks[0]!.label).toBeNull();
  });

  it("with no picks at all, gives waiver and trade targets for the next class", () => {
    const traded: SleeperTradedPick[] = ["2027", "2028"].flatMap((season) => [1, 2, 3, 4].map((round) => ({ season, round, roster_id: 10, owner_id: 3 })));
    const p = plan({ traded })!;
    expect(p.season).toBe("2027");
    expect(p.picks).toEqual([]);
    expect(p.noPicksIn).toEqual(["2027", "2028"]);
    expect(p.tradeTargets.map((t) => t.name)).toEqual(["Player 2027 2", "Player 2027 6", "Player 2027 10"]);
    expect(p.tradeTargets[0]!.usualRange).toMatch(/^1\.0\d/);
    // 48 picks from 120 players: lower WRs go undrafted.
    expect(p.waivers.length).toBeGreaterThan(0);
    for (const w of p.waivers) {
      expect(w.position).toBe("WR");
      expect(w.undraftedPct).toBeGreaterThanOrEqual(40);
      expect(w.freeAgent).toBe(false);
    }
  });

  it("after the league's real 2027 draft, lists actual free agents and plans for 2028", () => {
    const prospects = [...makeClass("2027", 40), ...makeClass("2028", 120)];
    const rs = rosters(12);
    // Every 2027 WR except two is on a roster.
    const wrs = prospects.filter((p) => p.draftClass === "2027" && p.position === "WR");
    const index = new Map<string, { name: string; position: string }>();
    wrs.slice(0, -2).forEach((p, i) => {
      index.set(`s${i}`, { name: p.name, position: "WR" });
      rs[i % 12]!.players!.push(`s${i}`);
    });
    const p = plan({ prospects, rs, index, drafts: [{ draft_id: "d27", season: "2027", status: "complete" }] })!;
    expect(p.season).toBe("2028");
    expect(p.waivers.map((w) => w.name)).toEqual(wrs.slice(-2).map((w) => w.name));
    expect(p.waivers.every((w) => w.freeAgent && w.undraftedPct === null)).toBe(true);
  });

  it("uses TEP scores when the league is TEP", () => {
    const tepNeeds: PositionNeed[] = [{ position: "TE", rosteredCount: 1, totalValue: 1, leagueAvgValue: 2, percentile: 10, needScore: 56 }];
    const rs = rosters(12);
    const args = {
      league: league(), rosters: rs, tradedPicks: [], drafts: [], myRosterId: 10,
      teamNames: new Map<number, string>(), prospects: makeClass("2027", 120), needs: tepNeeds,
      qbFormat: "1QB" as const, sleeperIndex: new Map(), now: NOW, random: seeded(2),
    };
    const std = buildDraftPlan({ ...args, teFormat: "STANDARD" })!;
    const tep = buildDraftPlan({ ...args, teFormat: "TEP" })!;
    const prospects = args.prospects;
    for (const [p, te] of [[std, "STANDARD"], [tep, "TEP"]] as const) {
      const bet = p.picks[0]!.bestBet!;
      const source = prospects.find((x) => x.id === bet.id)!;
      expect(bet.score).toBe(Math.round(getScoreForFormat(source, "1QB", te)! * 10) / 10);
    }
    const anyTe = prospects.find((x) => x.position === "TE")!;
    expect(getScoreForFormat(anyTe, "1QB", "TEP")).not.toBe(getScoreForFormat(anyTe, "1QB", "STANDARD"));
    expect(tep.position).toBe("TE");
  });

  it("never reaches far down the board for need: falls back to the best available", () => {
    // Every QB is a low-ranked prospect; QB is the lightest spot.
    const pool = makeClass("2027", 120).map((p) =>
      p.position === "QB" ? ({ ...p, preDraftScore: (p.preDraftScore ?? 0) - 40 }) as Prospect : p
    );
    const qbNeeds: PositionNeed[] = [{ position: "QB", rosteredCount: 1, totalValue: 1, leagueAvgValue: 2, percentile: 5, needScore: 61 }];
    const traded: SleeperTradedPick[] = [{ season: "2027", round: 1, roster_id: 2, owner_id: 10 }];
    const rs = rosters(12);
    const p = buildDraftPlan({
      league: league(), rosters: rs, tradedPicks: traded, drafts: [], myRosterId: 10,
      teamNames: new Map(), prospects: pool, needs: qbNeeds, qbFormat: "1QB", teFormat: "STANDARD",
      sleeperIndex: new Map(), now: NOW, random: seeded(4),
    })!;
    const first = p.picks[0]!;
    expect(first.label).toBe("1.02");
    expect(first.bestAvailable).toBe(true);
    expect(first.bestBet!.position).not.toBe("QB");
    for (const o of first.others) expect(o.position).not.toBe("QB");
  });

  it("recommends need-position players only within reach of the pick", () => {
    const p = plan()!; // owns 1.10 .. 4.10, WR need
    const pool = makeClass("2027", 120);
    const ranks = buildRanksWithinCollection(pool, "1QB");
    let checked = 0;
    for (const pick of p.picks) {
      for (const t of [pick.bestBet, ...pick.others].filter(Boolean)) {
        expect(ranks.get(t!.id)!).toBeLessThanOrEqual(reachLimit(pick.overall!, 12));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(3);
  });

  it("lets a player show at two picks when he's a real option at both", () => {
    // Back-to-back picks: 1.09 and 1.10. Whoever is "worth a look" at 1.09
    // but not the best bet is usually still there one pick later.
    const traded: SleeperTradedPick[] = [{ season: "2027", round: 1, roster_id: 9, owner_id: 10 }];
    const p = plan({ traded })!;
    expect(p.picks.map((x) => x.label).slice(0, 2)).toEqual(["1.09", "1.10"]);
    const firstOthers = p.picks[0]!.others.map((o) => o.id);
    const second = [p.picks[1]!.bestBet?.id, ...p.picks[1]!.others.map((o) => o.id)];
    expect(firstOthers.some((id) => second.includes(id))).toBe(true);
  });

  it("never takes a lower-tier player for need over a better tier that's likely there", () => {
    // 60 Blue Chip non-WRs (88 down to 80.2), and WRs that are only Starters.
    const nonWr = ["QB", "RB", "TE"] as const;
    const prospects = [
      ...Array.from({ length: 60 }, (_, i) => ({ id: `b${i}`, name: `Blue ${i}`, position: nonWr[i % 3], school: "S", preDraftScore: 88 - i * 0.13, hasDraftData: false, draftClass: "2027" })),
      ...Array.from({ length: 30 }, (_, i) => ({ id: `w${i}`, name: `Wide ${i}`, position: "WR", school: "S", preDraftScore: 76 - i * 0.2, hasDraftData: false, draftClass: "2027" })),
    ] as unknown as Prospect[];
    const p = plan({ prospects })!; // owns 1.10 .. 4.10, WR need
    const first = p.picks[0]!;
    expect(first.bestAvailable).toBe(true);
    expect(first.bestBet!.position).not.toBe("WR");
    expect(first.bestBet!.tier).toBe("Blue Chip");
  });

  it("still takes the need when the need player is in the same tier", () => {
    // Everyone 88 down to 80.1: one Blue Chip tier, positions interleaved.
    const prospects = Array.from({ length: 90 }, (_, i) => ({
      id: `x${i}`, name: `Same ${i}`, position: POS[i % 4], school: "S",
      preDraftScore: 88 - i * 0.09, hasDraftData: false, draftClass: "2027",
    })) as unknown as Prospect[];
    const p = plan({ prospects })!;
    const first = p.picks[0]!;
    expect(first.bestAvailable).toBe(false);
    expect(first.bestBet!.position).toBe("WR");
  });

  it("other options all have a real chance of being there", () => {
    const p = plan()!;
    for (const pick of p.picks) for (const o of pick.others) expect(o.availablePct).toBeGreaterThanOrEqual(25);
  });
});

