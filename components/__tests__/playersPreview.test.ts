// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { RankingsTable } from "@/components/rankings/RankingsTable";
import { buildRankingsPreview, parseRankingsUrlState } from "@/lib/rankingsQuery";
import type { Prospect } from "@/types/prospect";
const mocks = vi.hoisted(() => ({ params: new URLSearchParams() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => mocks.params, useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }), usePathname: () => "/players" }));
vi.mock("next/link", () => ({ default: ({ children, prefetch, ...props }: any) => React.createElement("a", props, children) }));
vi.mock("next/image", () => ({ default: ({ unoptimized, priority, fill, ...props }: any) => React.createElement("img", props) }));
vi.mock("@/components/watchlist/WatchlistButton", () => ({ WatchlistButton: () => null }));
vi.mock("@/components/auth/AuthProvider", () => ({ useAuth: () => ({ user: null, loading: false }) }));
vi.mock("@/lib/globalFormat", async (a) => ({ ...(await a<typeof import("@/lib/globalFormat")>()), getGlobalFormat: () => "SUPERFLEX", reportFormatUsed: vi.fn() }));
vi.mock("@/lib/usePullToRefresh", () => ({ usePullToRefresh: () => ({ pullDistance: 0, threshold: 70, refreshing: false }) }));
vi.mock("@/lib/track", () => ({ track: vi.fn() }));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const prospects = [
  { id: "wr1", name: "Wide One", position: "WR", hasDraftData: true, ddScoreSuperflex: 90, tierSuperflex: "Elite", ddRankSuperflex: 1, draftClass: "2022" },
  { id: "rb1", name: "Back One", position: "RB", hasDraftData: true, ddScoreSuperflex: 80, tierSuperflex: "Starter", ddRankSuperflex: 2, draftClass: "2022" },
] as Prospect[];

async function render(props: any, qs: string) {
  vi.stubGlobal("React", React); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(window.history, "replaceState").mockImplementation(() => {});
  mocks.params = new URLSearchParams(qs);
  const host = document.createElement("div"); document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(React.createElement(RankingsTable, { showClassColumn: true, ...props })));
  return { host, root };
}

it("shows the server-built page before the full list loads", async () => {
  const preview = buildRankingsPreview(prospects, parseRankingsUrlState((k) => new URLSearchParams("position=RB").get(k)));
  const { host, root } = await render({ prospects: [], preview }, "position=RB");
  expect(host.textContent).toContain("Back One");
  expect(host.textContent).not.toContain("Wide One");
  expect(host.textContent).toContain("Showing 1–1 of 1");
  await act(async () => root.unmount());
});

it("shows a loading state, not stale rows, when the view no longer matches the preview", async () => {
  const preview = buildRankingsPreview(prospects, parseRankingsUrlState(() => null));
  const { host, root } = await render({ prospects: [], preview }, "position=RB");
  expect(host.textContent).toContain("Loading players…");
  expect(host.textContent).not.toContain("No prospects match");
  await act(async () => root.render(React.createElement(RankingsTable, { showClassColumn: true, prospects })));
  expect(host.textContent).toContain("Back One");
  expect(host.textContent).not.toContain("Loading players…");
  await act(async () => root.unmount());
});
