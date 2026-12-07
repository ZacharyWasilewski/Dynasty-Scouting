import { describe, it, expect } from "vitest";
import { describeOutcome, outcomeText } from "@/lib/outcomeLabels";

describe("outcome labels (COPY-001)", () => {
  it.each([
    ["1YS (3)", "One-Year Starter (after 3 seasons)"],
    ["BUST (2)", "Bust (after 2 seasons)"],
    ["MYS", "Multi-Year Starter"],
    ["SuperStar", "Superstar"],
    ["Bench", "Bench Player"],
    ["Too Early (1)", "Too Early (after 1 season)"],
    ["RP", "Role Player"],
  ])("%s -> %s", (raw, expected) => expect(outcomeText(raw)).toBe(expected));
  it("handles empty and unknown codes", () => {
    expect(describeOutcome(undefined)).toBeUndefined();
    expect(outcomeText("Something New")).toBe("Something New");
  });
});
