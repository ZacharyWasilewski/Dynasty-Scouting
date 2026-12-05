import { describe, expect, it } from "vitest";
import { formatPct, formatPick, formatScore, formatSigned } from "@/lib/formatNumber";

describe("formatNumber", () => {
  it("formats scores with one decimal and a dash for missing values", () => {
    expect(formatScore(61.234)).toBe("61.2");
    expect(formatScore(undefined)).toBe("—");
    expect(formatScore(NaN)).toBe("—");
  });
  it("formats percentages", () => {
    expect(formatPct(0.204, true)).toBe("20%");
    expect(formatPct(63.6)).toBe("64%");
    expect(formatPct(null)).toBe("—");
  });
  it("signs differences with a true minus", () => {
    expect(formatSigned(0.03)).toBe("+0.030");
    expect(formatSigned(-0.041)).toBe("−0.041");
  });
  it("formats picks", () => {
    expect(formatPick(12)).toBe("#12");
    expect(formatPick(0)).toBe("—");
    expect(formatPick(undefined)).toBe("—");
  });
});
