import { describe, it, expect } from "vitest";
import { isMissStillInWindow } from "../outcomeWindow";

describe("isMissStillInWindow", () => {
  it("treats a miss with 1-4 seasons as unresolved", () => {
    for (const n of [1, 2, 3, 4]) expect(isMissStillInWindow(`BUST (${n})`, "MISS")).toBe(true);
  });
  it("keeps a miss with no number final", () => {
    expect(isMissStillInWindow("BUST", "MISS")).toBe(false);
    expect(isMissStillInWindow(undefined, "MISS")).toBe(false);
  });
  it("never touches hits", () => {
    expect(isMissStillInWindow("1YS (3)", "HIT")).toBe(false);
  });
  it("keeps a miss past the window final", () => {
    expect(isMissStillInWindow("BUST (5)", "MISS")).toBe(false);
  });
});
