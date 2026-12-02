import { describe, it, expect } from "vitest";
import { computeUncappedScores, mockWeight, parseScaleTables, prodGradeWeight, type UncappedRowInput } from "../uncappedScores";

const blank = (n: number) => Array.from({ length: n }, () => "");
function weightScales(): string[][] {
  const rows: string[][] = [];
  const set = (r: number, c: number, v: string) => { while (rows.length <= r) rows.push(blank(16)); rows[r]![c] = v; };
  set(1, 2, "RBS");
  set(3, 2, "ADP"); set(4, 2, "Lower Index"); set(5, 2, "Higher Index"); set(6, 2, "Weights");
  ["UDFA", "300", "100", "10"].forEach((v, i) => set(4, 3 + i, v));
  ["", "101", "11", "1"].forEach((v, i) => set(5, 3 + i, v));
  ["0", "0.1", "0.5", "1"].forEach((v, i) => set(6, 3 + i, v));
  set(6, 13, "18");
  set(8, 2, "PROD"); set(9, 2, "Index"); set(10, 2, "Weights");
  ["F", "A", "A+"].forEach((v, i) => set(9, 3 + i, v));
  ["0.1", "1", "1.04"].forEach((v, i) => set(10, 3 + i, v));
  set(10, 13, "6");
  set(12, 2, "WRS");
  return rows;
}

describe("Weight Scales parsing", () => {
  const t = parseScaleTables(weightScales());
  it("reads the capital bands and the RB production grades", () => {
    expect(mockWeight(t.RB.capital, 5)).toBeCloseTo(18, 8); // 1.0 * 18
    expect(mockWeight(t.RB.capital, 50)).toBeCloseTo(9, 8); // 0.5 * 18
    expect(mockWeight(t.RB.capital, "UDFA")).toBe(0);
    expect(mockWeight(t.RB.capital, 500)).toBeUndefined();
    expect(prodGradeWeight(t.RB.prodGrade, "a+")).toBeCloseTo(1.04 * 6, 8);
  });
});

describe("uncapped score recovery", () => {
  // Synthetic WR tab: Raw = SUM(4)/0.59, O.I.S. = SUM(5)/0.75, Prospect = SUM(all)
  const mk = (w: number[]): UncappedRowInput => {
    const raw = Math.round(Math.min(100, (w[0]! + w[1]! + w[2]! + w[3]!) / 0.59) * 100) / 100;
    const ois = Math.round(Math.min(100, (w[0]! + w[1]! + w[2]! + w[3]! + w[4]!) / 0.75) * 100) / 100;
    return { weights: w, raw, ois, prospect: Math.min(100, w.reduce((a, b) => a + b, 0)), mockWeight: 10, preDraft: Math.round(Math.min(100, (w[0]! + w[1]! + w[2]! + w[3]! + 10) / 0.75) * 100) / 100 };
  };
  const rows = [
    mk([20, 8, 10, 3, 12, 20]), mk([22, 9, 11, 3, 13, 22]), mk([18, 7, 9, 2, 10, 18]), mk([24, 9, 12, 3, 14, 23]),
    mk([19, 8, 10, 3, 11, 20]), mk([21, 9, 12, 4, 15, 25]), mk([31, 12, 16, 5, 16, 25]),
  ];
  it("rebuilds the true total only for rows the sheet capped, using a fitted divisor", () => {
    const res = computeUncappedScores("WR", rows);
    const top = res[6]!;
    expect(top.raw).toBeCloseTo((31 + 12 + 16 + 5) / 0.59, 1);
    expect(top.ois).toBeCloseTo((31 + 12 + 16 + 5 + 16) / 0.75, 1);
    expect(top.prospect).toBeCloseTo(105, 1);
    expect(res[0]).toEqual({});
  });
  it("leaves everything alone when the formula cannot be reproduced", () => {
    const broken = rows.map((r, i) => ({ ...r, raw: i === 6 ? 100 : (r.raw ?? 0) * (1 + (i % 2) * 0.2) }));
    expect(computeUncappedScores("WR", broken)[6]!.raw).toBeUndefined();
  });
});
