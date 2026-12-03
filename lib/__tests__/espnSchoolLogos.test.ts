import { describe, it, expect } from "vitest";
import { pickTeamId } from "../espnSchoolLogos";

describe("pickTeamId", () => {
  it("picks the college-football team whose name matches", () => {
    const items = [
      { uid: "s:20~l:28~t:1", displayName: "Ohio State Buckeyes" },
      { uid: "s:20~l:23~t:194", displayName: "Ohio State Buckeyes" },
      { uid: "s:20~l:23~t:9", displayName: "Ohio Bobcats" },
    ];
    expect(pickTeamId("OSU", items)).toBe("194");
  });
  it("does not confuse schools that share a prefix", () => {
    expect(pickTeamId("OU", [{ uid: "s:20~l:23~t:197", displayName: "Oklahoma State Cowboys" }])).toBeUndefined();
    expect(pickTeamId("MICH", [{ uid: "s:20~l:23~t:127", displayName: "Michigan State Spartans" }])).toBeUndefined();
  });
  it("refuses to guess between two matches", () => {
    const items = [
      { uid: "s:20~l:23~t:1", displayName: "Alabama Crimson Tide" },
      { uid: "s:20~l:23~t:2", displayName: "Alabama Crimson Tide" },
    ];
    expect(pickTeamId("BAMA", items)).toBeUndefined();
  });
});
