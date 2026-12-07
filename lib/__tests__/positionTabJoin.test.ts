import { describe, it, expect, vi } from "vitest";
import { mergePositionTabs, lookupRawData, type RawTabData } from "@/lib/googleSheets";
import type { Prospect } from "@/types/prospect";

const rec = (school: string, adp: number): RawTabData => ({ school, adp, opp: "WR1", metrics: {} });
const p = (name: string, position: string, draftClass: string) => ({ name, position, draftClass }) as unknown as Prospect;

describe("position-tab join", () => {
  const data = mergePositionTabs([
    ["WRS10", new Map([["mike williams", rec("CUSE", 101)]])],
    ["WRS17", new Map([["mike williams", rec("CLEM", 7)], ["only once", rec("BAMA", 40)]])],
  ]);

  it("gives same-name players their own class's row", () => {
    expect(lookupRawData(data, p("Mike Williams", "WR", "2017"))?.school).toBe("CLEM");
    expect(lookupRawData(data, p("Mike Williams", "WR", "2010"))?.adp).toBe(101);
  });

  it("falls back to a unique name filed under another year", () => {
    expect(lookupRawData(data, p("Only Once", "WR", "2018"))?.school).toBe("BAMA");
  });

  it("never guesses between two same-name rows from other years", () => {
    expect(lookupRawData(data, p("Mike Williams", "WR", "2019"))).toBeUndefined();
  });
});
