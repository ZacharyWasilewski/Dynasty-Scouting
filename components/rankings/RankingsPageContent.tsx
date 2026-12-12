"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Container } from "@/components/layout/Container";
import { RankingsTable } from "@/components/rankings/RankingsTable";
import type { LeagueFormat } from "@/lib/ddScore";
import { tierCountsForFormat, type RankingsPreview } from "@/lib/rankingsQuery";
import { TIER_DEFINITIONS } from "@/lib/tiers";
import { cn } from "@/lib/utils";
import type { Prospect } from "@/types/prospect";

/**
 * The "Full Hierarchy" chart used to live entirely in the server
 * page, computed once against a hardcoded 1QB baseline. Two real,
 * reported bugs with that: it never updated when the rankings table
 * below it changed format (a static number sitting above a live
 * one), and it counted undrafted/devy prospects using a tier derived
 * from their Pre-Draft Score — mixed into a chart that's meant to
 * represent the DD Score's own tier distribution specifically,
 * silently corrupting the real shape of that distribution with a
 * different score entirely. Moved here (a client component, in sync
 * with the rankings table's own format toggle via onFormatChange)
 * and restricted to drafted, DD-Score-only prospects — the same fix
 * already applied to the homepage hero for the identical reason.
 */
const LIST_URL = "/api/prospects?view=list";

export function RankingsPageContent({
  preview,
  serverTierCounts,
  version,
}: {
  /** The requested page, built on the server, so the full list doesn't have
   *  to be embedded in (and decoded from) the page itself. */
  preview: RankingsPreview;
  serverTierCounts: Record<LeagueFormat, Record<string, number>>;
  version: number | string;
}) {
  const [format, setFormat] = useState<LeagueFormat>("SUPERFLEX");
  const [hierarchyExpanded, setHierarchyExpanded] = useState(false);
  const handleFormatChange = useCallback((next: LeagueFormat) => setFormat(next), []);

  // The full list loads right after the page appears (gzipped JSON is far
  // cheaper for a phone to parse than the same data inside the page), and
  // from then on filtering, sorting and paging run in the browser as before.
  const [prospects, setProspects] = useState<Prospect[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const loadList = useCallback(async (url: string) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(url, { cache: "no-store" });
        if (res.ok) {
          const json = (await res.json()) as { prospects?: Prospect[] };
          if (Array.isArray(json.prospects) && json.prospects.length > 0) {
            setProspects(json.prospects);
            setLoadFailed(false);
            return;
          }
        }
      } catch {
        // retry below
      }
      await new Promise((resolve) => setTimeout(resolve, 800 * (attempt + 1)));
    }
    setLoadFailed(true);
  }, []);
  useEffect(() => {
    void loadList(`${LIST_URL}&v=${encodeURIComponent(String(version))}`);
  }, [loadList, version]);
  const reloadList = useCallback(() => loadList(LIST_URL), [loadList]);

  const tierCounts = prospects ? tierCountsForFormat(prospects, format) : serverTierCounts[format];
  const maxCount = Math.max(...TIER_DEFINITIONS.map((t) => tierCounts[t.name] ?? 0));
  const eliteCount = tierCounts["Elite"] ?? 0;

  return (
    <>
      <section className="border-b border-border bg-surface">
        <Container className="flex flex-col gap-8 py-8 sm:py-10 lg:flex-row lg:items-start lg:justify-between">
          <div className="lg:order-2">
            <p className="max-w-xl text-sm leading-relaxed text-ink-secondary">
              Every graded prospect, ranked by Dynasty Database Score.
              {eliteCount > 0 && (
                <>
                  {" "}Only{" "}
                  <Link href="/players?tier=Elite" prefetch={false} className="font-semibold text-accent hover:underline">
                    {eliteCount} {eliteCount === 1 ? "has" : "have"} ever cleared an Elite grade
                  </Link>
                  {". It is the rarest tier in the model."}
                </>
              )}
            </p>
          </div>

          {maxCount > 0 && (
            <div className="w-full shrink-0 lg:order-1 lg:w-[42rem] xl:w-[48rem]">
              <button
                type="button"
                onClick={() => setHierarchyExpanded((v) => !v)}
                className="relative after:absolute after:-inset-y-2.5 after:inset-x-0 after:content-[''] flex w-full items-center justify-between gap-2 lg:pointer-events-none"
              >
                <span className="font-headline text-sm uppercase text-ink-tertiary">
                  The Full Hierarchy
                </span>
                {/* Collapsed by default on mobile only — same reasoning
                    and same "View Full Distribution" pattern already
                    shipped on the class-year pages: 8 full tier rows
                    stacked above the search bar on a page people
                    return to repeatedly is a real, reported cost.
                    lg:hidden removes this toggle affordance entirely
                    at the breakpoint where the chart sits beside the
                    text instead of stacked above the list, so it
                    never costs extra scroll there in the first place. */}
                <span className="whitespace-nowrap font-mono text-[11px] uppercase tracking-wide text-accent lg:hidden">
                  {hierarchyExpanded ? "Hide ↑" : "View distribution ↓"}
                </span>
              </button>
              <div className={cn("mt-3 grid grid-cols-[max-content_minmax(0,1fr)] items-center gap-x-3 gap-y-2", !hierarchyExpanded && "hidden lg:grid")}>
                {TIER_DEFINITIONS.map((tier) => {
                  const count = tierCounts[tier.name] ?? 0;
                  const widthPct = maxCount > 0 ? (count / maxCount) * 100 : 0;
                  return (
                    <Link
                      key={tier.name}
                      href={`/players?tier=${encodeURIComponent(tier.name)}`} prefetch={false}
                      className="group contents"
                    >
                      <span className="whitespace-nowrap text-right font-mono text-[11px] uppercase tracking-wide text-ink-secondary group-hover:text-ink">
                        {tier.name} <span className="text-ink-tertiary">({count})</span>
                      </span>
                      <div className="min-w-0">
                        <span
                          className="block h-4 max-w-full rounded-r transition-[width] duration-300"
                          style={{ width: `${widthPct}%`, backgroundColor: tier.color }}
                        />
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
        </Container>
      </section>

      <section className="bg-void py-10">
        <Container>
          {loadFailed && !prospects && (
            <p role="alert" className="mb-3 rounded-lg border border-border bg-surface px-4 py-3 text-sm text-ink-secondary">
              Couldn&apos;t load the full player list.{" "}
              <button type="button" onClick={() => { setLoadFailed(false); void reloadList(); }} className="font-semibold text-accent hover:underline">
                Try again
              </button>
            </p>
          )}
          <RankingsTable
            prospects={prospects ?? []}
            preview={prospects ? undefined : preview}
            onRefresh={reloadList}
            showClassColumn
            onFormatChange={handleFormatChange}
          />
        </Container>
      </section>
    </>
  );
}
