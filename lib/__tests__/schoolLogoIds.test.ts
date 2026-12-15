import { describe, it, expect } from "vitest";
import { KNOWN_TEAM_IDS, getSchoolLogoIndex } from "@/lib/collegePhotos";
import { schoolMatchesSubtitle } from "@/lib/schoolNames";

describe("school logos", () => {
  it("has a fixed ESPN id for the schools that used to come back blank", () => {
    expect(KNOWN_TEAM_IDS.BAMA).toBe("333");
    expect(KNOWN_TEAM_IDS.TENN).toBe("2633");
    expect(KNOWN_TEAM_IDS.SC).toBe("2579");
  });

  it("never gives two different schools the same id by accident", () => {
    const byId = new Map<string, string[]>();
    for (const [abbr, id] of Object.entries(KNOWN_TEAM_IDS)) byId.set(id, [...(byId.get(id) ?? []), abbr]);
    const aliases = new Set(["197", "154", "275", "249", "309", "79", "2348", "149"]); // OK ST./OKST, WAKE/WF, WIS/WISC, UNT/N TEX, UL/ULL, S ILL/SIU, LA TECH/LTU, MONT/MON
    for (const [id, abbrs] of byId) if (abbrs.length > 1) expect(aliases.has(id)).toBe(true);
  });

  it("builds logo URLs for known schools even when ESPN's team list is unreachable", async () => {
    const index = await getSchoolLogoIndex(["BAMA", "tenn", "SC", "SEMO"]);
    expect(index.get("BAMA")).toBe("https://a.espncdn.com/i/teamlogos/ncaa/500/333.png");
    expect(index.get("TENN")).toBe("https://a.espncdn.com/i/teamlogos/ncaa/500/2633.png");
    expect(index.get("SEMO")).toBe("https://a.espncdn.com/i/teamlogos/ncaa/500/2546.png");
  });

  it("covers the Division II/III schools and uses a flag for Germany", async () => {
    const codes = ["ASH", "C MIZZ ST.", "EC OK", "GVSU", "LRU", "MT UNION", "NHU", "PITT ST.", "SVSU", "VA ST.", "W. BAMA", "WTAMU"];
    const index = await getSchoolLogoIndex([...codes, "GERMANY"]);
    for (const c of codes) expect(index.get(c)).toMatch(/^https:\/\/a\.espncdn\.com\/i\/teamlogos\/ncaa\/500\/\d+\.png$/);
    expect(index.get("MT UNION")).toBe("https://a.espncdn.com/i/teamlogos/ncaa/500/426.png");
    expect(index.get("GERMANY")).toBe("/school-logos/germany.svg");
  });

  it("doesn't confuse Alabama, Tennessee or South Carolina with their namesakes", () => {
    expect(schoolMatchesSubtitle("BAMA", "Alabama Crimson Tide")).toBe(true);
    expect(schoolMatchesSubtitle("BAMA", "Alabama State Hornets")).toBe(false);
    expect(schoolMatchesSubtitle("TENN", "Tennessee State Tigers")).toBe(false);
    expect(schoolMatchesSubtitle("SC", "South Carolina State Bulldogs")).toBe(false);
  });
});
