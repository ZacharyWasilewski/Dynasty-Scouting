import { describe, it, expect } from "vitest";
import { playerMatches, playerMatchScore, normalizeSearch } from "@/lib/search";

const chase = { name: "Ja'Marr Chase", school: "LSU", position: "WR" };
const jsn = { name: "Jaxon Smith-Njigba", school: "OSU", position: "WR" };
const arsb = { name: "Amon-Ra St. Brown", school: "USC", position: "WR" };
const daRel = { name: "Da’Rel Scott", school: "MARY", position: "RB" };

describe("shared player search (FUNC-003)", () => {
  it.each([
    [chase, "jamarr"], [chase, "ja'marr"], [chase, "ja’marr"], [chase, "JA'MARR"], [chase, "  chase  "],
    [jsn, "smith njigba"], [jsn, "smith-njigba"], [jsn, "smithnjigba"], [jsn, "ohio state"],
    [arsb, "st brown"], [arsb, "st. brown"], [arsb, "amon ra"], [daRel, "da'rel"], [daRel, "darel"],
  ])("%o matches %s", (p, q) => {
    expect(playerMatches(p, q)).toBe(true);
  });
  it("does not over-match", () => {
    expect(playerMatches(chase, "zzzz")).toBe(false);
    expect(playerMatches(chase, "lsu", [])).toBe(false);
  });
  it("treats first- and last-name starts alike, above contains and school hits", () => {
    expect(playerMatchScore(chase, "ja")).toBe(playerMatchScore(chase, "chase"));
    expect(playerMatchScore(chase, "chase")).toBeGreaterThan(playerMatchScore(chase, "arr"));
    expect(playerMatchScore(chase, "arr")).toBeGreaterThan(playerMatchScore(chase, "lsu"));
  });
  it("normalizes accents and punctuation", () => {
    expect(normalizeSearch("  Lé'Veon  Bell.  ")).toBe("leveon bell");
  });
});
