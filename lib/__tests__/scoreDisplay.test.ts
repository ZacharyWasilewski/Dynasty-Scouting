import { describe, it, expect } from "vitest";
import { belowTierLineSafe, TIER_LINES } from "../scoreDisplay";
import { DD_TIER_DEFINITIONS, getTierForScore } from "../tiers";

describe("belowTierLineSafe", () => {
  it("rounds down when ordinary rounding would reach a tier line the player has not crossed", () => {
    for (const line of TIER_LINES) {
      const v = belowTierLineSafe(line - 0.03);
      expect(v.toFixed(1)).toBe((line - 0.1).toFixed(1));
      expect(getTierForScore(v)).toBe(getTierForScore(line - 0.03));
    }
  });
  it("leaves everything else alone", () => {
    expect(belowTierLineSafe(80)).toBe(80);
    expect(belowTierLineSafe(80.04)).toBe(80.04);
    expect(belowTierLineSafe(79.94)).toBe(79.94);
    expect(belowTierLineSafe(92.66)).toBe(92.66);
    expect(belowTierLineSafe(99.99)).toBe(99.99);
  });
  it("stays in step with the real tier lines", () => {
    expect([...TIER_LINES]).toEqual(DD_TIER_DEFINITIONS.map((t) => t.min).filter((m) => m > 0).sort((a, b) => a - b));
  });
});
