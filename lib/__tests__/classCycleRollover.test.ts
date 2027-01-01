import { describe, expect, it } from "vitest";
import { getActiveClassYear } from "@/lib/classCycle";
import type { Prospect } from "@/types/prospect";

const p = (draftClass: string, hasDraftData = false) => ({ draftClass, hasDraftData } as unknown as Prospect);
const data = [p("2026", true), p("2027"), p("2028"), p("2029")];

describe("getActiveClassYear rollover", () => {
  it("keeps the current year's class from January through August", () => {
    expect(getActiveClassYear(data, new Date(2027, 0, 1))).toBe("2027");
    expect(getActiveClassYear(data, new Date(2027, 3, 20))).toBe("2027");
    expect(getActiveClassYear(data, new Date(2027, 7, 31))).toBe("2027");
  });
  it("rolls to the next class in September", () => {
    expect(getActiveClassYear(data, new Date(2027, 8, 1))).toBe("2028");
    expect(getActiveClassYear(data, new Date(2026, 11, 23))).toBe("2027");
  });
  it("falls back when the target class is not in the sheet", () => {
    expect(getActiveClassYear([p("2027"), p("2029")], new Date(2027, 8, 1))).toBe("2029");
    expect(getActiveClassYear([p("2028")], new Date(2027, 2, 1))).toBe("2028");
  });
});
