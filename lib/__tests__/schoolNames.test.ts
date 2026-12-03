import { describe, it, expect } from "vitest";
import { schoolMatchesSubtitle } from "../schoolNames";

describe("schoolMatchesSubtitle", () => {
  it("matches the school named in the subtitle", () => {
    expect(schoolMatchesSubtitle("OSU", "Ohio State Buckeyes")).toBe(true);
    expect(schoolMatchesSubtitle("BAMA", "Alabama Crimson Tide")).toBe(true);
    expect(schoolMatchesSubtitle("OK ST.", "Oklahoma State Cowboys")).toBe(true);
  });
  it("rejects a different school, including ones that share a prefix", () => {
    expect(schoolMatchesSubtitle("OU", "Oklahoma State Cowboys")).toBe(false);
    expect(schoolMatchesSubtitle("MICH", "Michigan State Spartans")).toBe(false);
    expect(schoolMatchesSubtitle("FLA", "Florida State Seminoles")).toBe(false);
    expect(schoolMatchesSubtitle("MIA", "Miami (OH) RedHawks")).toBe(false);
    expect(schoolMatchesSubtitle("UGA", "Georgia Tech Yellow Jackets")).toBe(false);
    expect(schoolMatchesSubtitle("TEX", "Texas A&M Aggies")).toBe(false);
  });
  it("never decides when the school or subtitle is unknown", () => {
    expect(schoolMatchesSubtitle(undefined, "Ohio State Buckeyes")).toBeNull();
    expect(schoolMatchesSubtitle("ZZZ", "Ohio State Buckeyes")).toBeNull();
    expect(schoolMatchesSubtitle("OSU", "")).toBeNull();
    expect(schoolMatchesSubtitle("OSU", "Free Agent")).toBeNull();
  });
});

describe("schoolMatchesSubtitle: accents and punctuation", () => {
  it("handles San José State and Hawai'i", () => {
    expect(schoolMatchesSubtitle("SJSU", "San José State Spartans")).toBe(true);
    expect(schoolMatchesSubtitle("HAW", "Hawai'i Rainbow Warriors")).toBe(true);
    expect(schoolMatchesSubtitle("SDSU", "San Diego State Aztecs")).toBe(true);
    expect(schoolMatchesSubtitle("MIAMI OH", "Miami (OH) RedHawks")).toBe(true);
    expect(schoolMatchesSubtitle("MIA", "Miami Hurricanes")).toBe(true);
  });
});
