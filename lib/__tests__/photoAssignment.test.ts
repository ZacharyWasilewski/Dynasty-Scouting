import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { assignProspectPhotos, assignSchoolLogos } from "@/lib/googleSheets";
import type { Prospect } from "@/types/prospect";

function prospect(overrides: Partial<Prospect> & { id: string }): Prospect {
  return {
    name: overrides.id,
    position: "WR",
    ...overrides,
  } as Prospect;
}

let errorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  errorSpy.mockRestore();
});

describe("assignProspectPhotos", () => {
  it("never gives a college player a same-name player's photo from another school", () => {
    const collegePhotoIndex = new Map([
      ["darius taylor|VA TECH", "virginia-tech-url"],
      ["darius taylor|MINN", "minnesota-url"],
    ]);
    const minn = prospect({ id: "a", name: "Darius Taylor", position: "RB", hasDraftData: false, school: "MINN" });
    const other = prospect({ id: "b", name: "Darius Taylor", position: "RB", hasDraftData: false, school: "OSU" });
    assignProspectPhotos([minn, other], new Map(), collegePhotoIndex, new Map(), new Map());
    expect(minn.photoUrl).toBe("minnesota-url");
    expect(other.photoUrl).toBeUndefined();
  });

  it("uses the roster only from the matching school when that roster lacks the player", () => {
    const collegePhotoIndex = new Map([["darius taylor|VA TECH", "virginia-tech-url"]]);
    const minn = prospect({ id: "a", name: "Darius Taylor", position: "RB", hasDraftData: false, school: "MINN" });
    assignProspectPhotos([minn], new Map(), collegePhotoIndex, new Map(), new Map());
    expect(minn.photoUrl).toBeUndefined();
  });

  it("routes a drafted player (hasDraftData true) through the Sleeper index, never ESPN", () => {
    const photoIndex = new Map([["nkeal harry|WR", "sleeper-url"]]);
    const collegePhotoIndex = new Map([["nkeal harry|ASU", "espn-url"]]);
    const p = prospect({ id: "a", name: "N'Keal Harry", hasDraftData: true, school: "ASU" });

    assignProspectPhotos([p], photoIndex, collegePhotoIndex, new Map(), new Map());

    expect(p.photoUrl).toBe("sleeper-url");
  });

  it("routes a devy player (hasDraftData not true) through ESPN college rosters, never Sleeper", () => {
    const photoIndex = new Map([["hollywood smothers|RB", "wrong-sleeper-namesake-url"]]);
    const collegePhotoIndex = new Map([["hollywood smothers|TEX", "real-espn-url"]]);
    const p = prospect({ id: "a", name: "Hollywood Smothers", position: "RB", hasDraftData: false, school: "TEX" });

    assignProspectPhotos([p], photoIndex, collegePhotoIndex, new Map(), new Map());

    expect(p.photoUrl).toBe("real-espn-url");
  });

  it("treats hasDraftData === undefined the same as false — routes to ESPN, not Sleeper", () => {
    const photoIndex = new Map([["a|WR", "sleeper-url"]]);
    const collegePhotoIndex = new Map([["a|TEX", "espn-url"]]);
    const p = prospect({ id: "a", hasDraftData: undefined, school: "TEX" });

    assignProspectPhotos([p], photoIndex, collegePhotoIndex, new Map(), new Map());

    expect(p.photoUrl).toBe("espn-url");
  });

  it("falls back to the ESPN NFL match for a drafted player Sleeper no longer lists", () => {
    const p = prospect({ id: "a", name: "Jalen Saunders", hasDraftData: true });
    assignProspectPhotos([p], new Map(), new Map(), new Map(), new Map(), new Map([["jalen saunders", "espn-nfl-url"]]));
    expect(p.photoUrl).toBe("espn-nfl-url");
  });

  it("still prefers Sleeper over the ESPN NFL fallback", () => {
    const p = prospect({ id: "a", name: "N'Keal Harry", hasDraftData: true });
    assignProspectPhotos([p], new Map([["nkeal harry|WR", "sleeper-url"]]), new Map(), new Map(), new Map(), new Map([["nkeal harry", "espn-nfl-url"]]));
    expect(p.photoUrl).toBe("sleeper-url");
  });

  it("leaves photoUrl unset when nothing matches in either index", () => {
    const p = prospect({ id: "a", hasDraftData: true });
    assignProspectPhotos([p], new Map(), new Map(), new Map(), new Map());
    expect(p.photoUrl).toBeUndefined();
  });

  it("REGRESSION: fires a loud invariant violation if called on a large list where nobody has hasDraftData === true — this is the exact bug that shipped (called before applySubScores had run)", () => {
    const prospects = Array.from({ length: 60 }, (_, i) =>
      prospect({ id: `p${i}`, hasDraftData: undefined })
    );

    assignProspectPhotos(prospects, new Map(), new Map(), new Map(), new Map());

    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("INVARIANT VIOLATION"));
  });

  it("does NOT false-positive the invariant check on a small, legitimately all-devy list", () => {
    const prospects = Array.from({ length: 10 }, (_, i) =>
      prospect({ id: `p${i}`, hasDraftData: false })
    );

    assignProspectPhotos(prospects, new Map(), new Map(), new Map(), new Map());

    const violationCalls = errorSpy.mock.calls.filter((call) =>
      String(call[0]).includes("INVARIANT VIOLATION")
    );
    expect(violationCalls).toHaveLength(0);
  });

  it("does NOT fire the invariant check when at least one prospect is correctly marked drafted", () => {
    const prospects = [
      prospect({ id: "drafted", hasDraftData: true }),
      ...Array.from({ length: 60 }, (_, i) => prospect({ id: `devy${i}`, hasDraftData: false })),
    ];

    assignProspectPhotos(prospects, new Map(), new Map(), new Map(), new Map());

    const violationCalls = errorSpy.mock.calls.filter((call) =>
      String(call[0]).includes("INVARIANT VIOLATION")
    );
    expect(violationCalls).toHaveLength(0);
  });
});

describe("assignSchoolLogos", () => {
  it("assigns a logo URL to a prospect whose school matches the index, case-insensitively", () => {
    const logoIndex = new Map([["TEX", "https://a.espncdn.com/i/teamlogos/ncaa/500/251.png"]]);
    const p = prospect({ id: "a", school: "tex" });
    assignSchoolLogos([p], logoIndex);
    expect(p.schoolLogoUrl).toBe("https://a.espncdn.com/i/teamlogos/ncaa/500/251.png");
  });

  it("applies equally to a drafted player, unlike photo assignment which branches on hasDraftData", () => {
    const logoIndex = new Map([["TEX", "logo-url"]]);
    const p = prospect({ id: "a", school: "TEX", hasDraftData: true });
    assignSchoolLogos([p], logoIndex);
    expect(p.schoolLogoUrl).toBe("logo-url");
  });

  it("leaves schoolLogoUrl unset for a prospect with no school", () => {
    const p = prospect({ id: "a", school: undefined });
    assignSchoolLogos([p], new Map([["TEX", "logo-url"]]));
    expect(p.schoolLogoUrl).toBeUndefined();
  });

  it("leaves schoolLogoUrl unset when the school isn't in the index at all", () => {
    const p = prospect({ id: "a", school: "SOME UNKNOWN SCHOOL" });
    assignSchoolLogos([p], new Map([["TEX", "logo-url"]]));
    expect(p.schoolLogoUrl).toBeUndefined();
  });
});

describe("nflverse bio fallback", () => {
  it("parses and looks up retired player measurements, and ignores ambiguous names", async () => {
    const { parseNflverseBios, lookupNflverseBio } = await import("../nflverseBios");
    const csv = [
      "display_name,position,height,weight,draft_year",
      'Jahvid Best,RB,70,199,2010',
      "Mike Williams,WR,76,218,2010",
      "Mike Williams,WR,74,210,2017",
    ].join("\n");
    const idx = parseNflverseBios(csv);
    expect(lookupNflverseBio(idx, "Jahvid Best", "RB")).toEqual({ heightIn: 70, weightLbs: 199 });
    expect(lookupNflverseBio(idx, "Mike Williams", "WR")).toBeUndefined();
    expect(lookupNflverseBio(idx, "Mike Williams", "WR", 2017)?.heightIn).toBe(74);
  });
});

describe("ESPN search fallback for current college prospects", () => {
  it("fills a photo and measurements the roster index missed, without overriding the roster photo", () => {
    const rosterHit = prospect({ id: "a", name: "Roster Guy", hasDraftData: false, school: "OSU" });
    const searchHit = prospect({ id: "b", name: "Search Guy", hasDraftData: false, school: "OSU" });
    const collegePhotoIndex = new Map([["roster guy|OSU", "roster-url"]]);
    const espnCollege = new Map([["roster guy", "search-url-1"], ["search guy", "search-url-2"]]);
    const espnCollegeBio = new Map([["search guy", { heightIn: 74, weightLbs: 200 }]]);
    assignProspectPhotos([rosterHit, searchHit], new Map(), collegePhotoIndex, new Map(), new Map(), new Map(), new Map(), new Map(), espnCollege, espnCollegeBio);
    expect(rosterHit.photoUrl).toBe("roster-url");
    expect(searchHit.photoUrl).toBe("search-url-2");
    expect(searchHit.heightIn).toBe(74);
  });

  it("never gives a drafted player the college search photo", () => {
    const p = prospect({ id: "c", name: "Search Guy", hasDraftData: true });
    assignProspectPhotos([p], new Map(), new Map(), new Map(), new Map(), new Map(), new Map(), new Map(), new Map([["search guy", "college-url"]]));
    expect(p.photoUrl).toBeUndefined();
  });
});
