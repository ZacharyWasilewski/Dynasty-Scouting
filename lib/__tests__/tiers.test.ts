import { describe, it, expect } from "vitest";
import { getTierForScore, getTierColor } from "@/lib/tiers";

describe("getTierForScore", () => {
  it("returns undefined for an undefined score", () => {
    expect(getTierForScore(undefined)).toBeUndefined();
  });
  it("uses the round-number tier lines at every boundary", () => {
    expect(getTierForScore(90)).toBe("Elite");
    expect(getTierForScore(89.9)).toBe("Blue Chip");
    expect(getTierForScore(80)).toBe("Blue Chip");
    expect(getTierForScore(79.9)).toBe("Starter");
    expect(getTierForScore(70)).toBe("Starter");
    expect(getTierForScore(60)).toBe("Flex");
    expect(getTierForScore(50)).toBe("Upside Shot");
    expect(getTierForScore(40)).toBe("Bench");
    expect(getTierForScore(30)).toBe("Taxi Squad");
    expect(getTierForScore(0)).toBe("Roster Clogger");
  });
  it("returns undefined for a negative score", () => {
    expect(getTierForScore(-1)).toBeUndefined();
  });
});

describe("getTierColor", () => {
  it("returns the defined hex color for a known tier", () => {
    expect(getTierColor("Elite")).toBe("#7C3AED");
    expect(getTierColor("Roster Clogger")).toBe("#B91C1C");
  });
});


import { getDDTierForScore, getTierForStageScore } from "@/lib/tiers";

describe("DD tier lines", () => {
  it("uses round-number cutoffs for DD scores", () => {
    expect(getDDTierForScore(90)).toBe("Elite");
    expect(getDDTierForScore(89.9)).toBe("Blue Chip");
    expect(getDDTierForScore(80)).toBe("Blue Chip");
    expect(getDDTierForScore(70)).toBe("Starter");
    expect(getDDTierForScore(60)).toBe("Flex");
    expect(getDDTierForScore(50)).toBe("Upside Shot");
    expect(getDDTierForScore(40)).toBe("Bench");
    expect(getDDTierForScore(30)).toBe("Taxi Squad");
    expect(getDDTierForScore(29.9)).toBe("Roster Clogger");
  });
  it("every stage shares the same lines", () => {
    for (const stage of ["dd", "preDraft", "raw", "positional"]) expect(getTierForStageScore(92, stage)).toBe("Elite");
  });
});
