import { describe, it, expect } from "vitest";
import { getTierForScore, getTierColor } from "@/lib/tiers";

describe("getTierForScore", () => {
  it("returns undefined for undefined input", () => {
    expect(getTierForScore(undefined)).toBeUndefined();
  });

  it("uses inclusive lower bounds at each tier boundary", () => {
    expect(getTierForScore(95)).toBe("Elite");
    expect(getTierForScore(94.9)).toBe("Blue Chip");
    expect(getTierForScore(84)).toBe("Blue Chip");
    expect(getTierForScore(83.9)).toBe("Starter");
    expect(getTierForScore(74)).toBe("Starter");
    expect(getTierForScore(63)).toBe("Flex");
    expect(getTierForScore(53)).toBe("Upside Shot");
    expect(getTierForScore(42)).toBe("Bench");
    expect(getTierForScore(30)).toBe("Taxi Squad");
    expect(getTierForScore(0)).toBe("Roster Clogger");
  });

  it("returns undefined below the lowest tier's floor", () => {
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
  it("only the DD stage uses them; other stages keep the original lines", () => {
    expect(getTierForStageScore(92, "dd")).toBe("Blue Chip".replace("Blue Chip", "Elite"));
    expect(getTierForStageScore(92, "preDraft")).toBe("Blue Chip");
    expect(getTierForStageScore(92, "raw")).toBe("Blue Chip");
  });
});
