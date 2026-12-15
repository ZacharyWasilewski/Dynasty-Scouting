// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import type { Prospect } from "@/types/prospect";
import { SchoolsSection } from "@/components/analytics/SchoolsSection";
import { AnalyticsDataProvider } from "@/components/analytics/AnalyticsData";
import { ScoringModeProvider, useScoringMode } from "@/components/analytics/ScoringModeContext";
import { LeagueFormatProvider } from "@/components/analytics/LeagueFormatContext";

vi.mock("next/link", () => ({ default: ({ children, prefetch, ...props }: any) => React.createElement("a", props, children) }));
vi.mock("@/lib/globalFormat", async (a) => ({ ...(await a<typeof import("@/lib/globalFormat")>()), getGlobalFormat: () => "SUPERFLEX", reportFormatUsed: vi.fn() }));
afterEach(() => { vi.unstubAllGlobals(); document.body.innerHTML = ""; localStorage.clear(); });

let n = 0;
const P = (extra: Partial<Prospect>): Prospect =>
  ({ id: `p${++n}`, name: `Player ${n}`, position: "WR", hasDraftData: true, draftClass: "2015", ...extra } as Prospect);
// Small school with 5 finals and 4 hits (fewer points); big school with 6 finals, 3 hits but two Superstars.
const prospects = [
  ...[1, 2, 3, 4].map((i) => P({ school: "TUL", name: `Tulane Hit ${i}`, hitMiss: "HIT", finish: "1YS", ddScoreSuperflex: 60 + i })),
  P({ school: "TUL", hitMiss: "MISS", finish: "BUST", ddScoreSuperflex: 50 }),
  P({ school: "BAMA", name: "Bama Star", hitMiss: "HIT", finish: "SuperStar", ddScoreSuperflex: 92, ddHitProbability: 0.5 }),
  P({ school: "BAMA", name: "Bama Star Two", hitMiss: "HIT", finish: "SuperStar", ddScoreSuperflex: 88, ddHitProbability: 0.5 }),
  P({ school: "BAMA", name: "Bama Stud", hitMiss: "HIT", finish: "Stud", ddScoreSuperflex: 95, ddHitProbability: 0.5 }),
  ...[1, 2, 3].map(() => P({ school: "BAMA", hitMiss: "MISS", finish: "BUST", ddScoreSuperflex: 70, ddHitProbability: 0.2 })),
  P({ school: "TINY", hitMiss: "HIT", finish: "SuperStar", ddScoreSuperflex: 99 }),
];

function ModeSwitch() {
  const { setMode } = useScoringMode();
  return React.createElement("button", { id: "to-weighted", onClick: () => setMode("weighted") }, "w");
}

async function render() {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(
    React.createElement(ScoringModeProvider, null,
      React.createElement(LeagueFormatProvider, null,
        React.createElement(AnalyticsDataProvider, { prospects } as React.ComponentProps<typeof AnalyticsDataProvider>, React.createElement(ModeSwitch), React.createElement(SchoolsSection))))
  ));
  return { host, root };
}
const desktopSchools = (host: HTMLElement) => [...host.querySelectorAll("table tbody tr td:nth-child(2)")].map((td) => td.textContent);
const click = async (el: Element | null | undefined) => { await act(async () => { (el as HTMLElement).click(); }); };

it("ranks by hits, lists every school, sorts small samples last by rate, and switches to hit points in Weighted", async () => {
  const { host, root } = await render();
  expect(desktopSchools(host)).toEqual(["Tulane", "Alabama", "TINY"]);
  expect(host.textContent).toContain("80% of 5");
  // Hit rate: TINY's 100% (1 of 1) sorts after the schools with 5+ final careers.
  await click([...host.querySelectorAll("table thead th button")].find((b) => b.textContent?.includes("Hit rate")));
  expect(desktopSchools(host)).toEqual(["Tulane", "Alabama", "TINY"]);
  expect(host.textContent).toContain("100% of 1");

  await click(host.querySelector("#to-weighted"));
  expect(desktopSchools(host)).toEqual(["Alabama", "Tulane", "TINY"]);
  expect(host.textContent).toContain("360"); // 130 + 130 + 100
  await act(async () => root.unmount());
});

it("expands a school with best hits ordered by outcome then DD Score, linking to players", async () => {
  const { host } = await render();
  const bamaRow = [...host.querySelectorAll("table tbody tr")].find((tr) => tr.textContent?.includes("Alabama"));
  await click(bamaRow?.querySelector("button"));
  const detail = bamaRow?.nextElementSibling;
  const names = [...(detail?.querySelectorAll("ul")[0]?.querySelectorAll("a") ?? [])].map((a) => a.textContent);
  expect(names).toEqual(["Bama Star", "Bama Star Two", "Bama Stud"]);
  expect(detail?.querySelector('a[href^="/players?school=BAMA"]')?.textContent).toContain("All 6 Alabama prospects");
});

it("shows the optional vs. grades and score-count columns", async () => {
  const { host } = await render();
  const chips = [...host.querySelectorAll("button[aria-pressed]")].filter((b) => /Score counts|vs\. grades/.test(b.textContent ?? ""));
  for (const chip of chips) await click(chip);
  const headers = [...host.querySelectorAll("table thead th")].map((th) => th.textContent);
  expect(headers).toEqual(expect.arrayContaining(["95+", "60+", "vs. grades"]));
  expect(host.textContent).toContain("+0.9 (3 vs. 2.1)");
});
