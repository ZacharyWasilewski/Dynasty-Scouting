"use client";

import { useEffect, useState } from "react";
import { Target, Database, Layers, TrendingUp } from "@/components/ui/SiteIcons";
import { Container } from "@/components/layout/Container";
import { formatInterval } from "@/lib/wilson";
import { computeCombinedHitRate, overallStats, selectionFromLeagueFormat } from "@/lib/analytics";
import { GLOBAL_FORMAT_EVENT, getGlobalFormat } from "@/lib/globalFormat";
import type { LeagueFormat } from "@/lib/ddScore";
import ladder from "@/lib/data/validationLadder.json";
import Link from "next/link";
import type { Prospect } from "@/types/prospect";

/**
 * Every number here is computed live from the same underlying data
 * the rest of the site uses — nothing here is a marketing figure
 * invented for this section specifically. If the hit rate reads
 * differently than expected, that's the actual current number, not
 * a copy bug.
 *
 * Real, confirmed gap this fixes: computeCombinedHitRate accepts a
 * format parameter (Blue Chip+ hit rate genuinely differs by league
 * format, the same way it does on every Position page), but this
 * call site never passed one, briefly rendering the wrong default before the global preference loaded
 * of the site's actual sticky format preference. This page has no
 * format toggle of its own, so — same pattern used elsewhere on the
 * homepage — it now reads the same cross-page sticky preference
 * every other listing page respects, rather than a fixed baseline.
 */
export function ModelTrackRecord({ prospects }: { prospects: Prospect[] }) {
  const [format, setFormat] = useState<LeagueFormat>("SUPERFLEX");
  useEffect(() => {
    const sync = (event?: Event) => setFormat((event as CustomEvent<LeagueFormat> | undefined)?.detail ?? getGlobalFormat());
    sync();
    window.addEventListener(GLOBAL_FORMAT_EVENT, sync);
    return () => window.removeEventListener(GLOBAL_FORMAT_EVENT, sync);
  }, []);

  const stats = overallStats(prospects);
  const topTier = computeCombinedHitRate(prospects, ["Elite", "Blue Chip"], selectionFromLeagueFormat(format));

  const modelPositions = new Set(prospects.filter((p) => p.position === "QB" || p.position === "RB" || p.position === "WR" || p.position === "TE").map((p) => p.position)).size;

  const secondaryItems = [
    {
      icon: Database,
      value: stats.total.toLocaleString("en-US"),
      label: "Prospects Graded",
      detail: "Every dynasty-relevant rookie tracked since 2010, still growing.",
    },
    {
      icon: Layers,
      value: String(stats.classesTracked),
      label: "Draft Classes",
      detail: "Full historical boards, not just the current cycle.",
    },
    {
      icon: TrendingUp,
      value: String(modelPositions),
      label: "Position-Specific Models",
      detail: "QB, RB, WR, TE, each graded on its own metrics, calibrated separately.",
    },
  ];

  return (
    <section className="border-b border-border bg-void py-12 sm:py-24">
      <Container>
        <div className="max-w-2xl">
          <span className="font-headline text-sm uppercase text-accent">Track Record</span>
          <h2 className="mt-3 font-headline text-4xl uppercase leading-[0.95] tracking-tight text-ink sm:text-5xl">
            Built on outcomes,
            <br />
            not opinions.
          </h2>
          <p className="mt-4 text-base leading-relaxed text-ink-secondary">
            Every outcome of every player is tracked to keep the model accountable. This is where it currently stands.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-ink-tertiary">
            Retrospective check on {ladder.n} resolved prospects ({ladder.testYears[0]}–{ladder.testYears[1]} classes): the published score ranked a future hit above a miss {Math.round((ladder.postDraft.find((r) => r.key === "pro")?.auc ?? 0) * 100)}% of the time, versus {Math.round((ladder.postDraft.find((r) => r.key === "capital")?.auc ?? 0) * 100)}% for NFL draft slot alone. That gap is within chance; the draft-night Opportunity label is what adds a clear lift.{" "}
            <Link href="/analytics#performance" prefetch={false} className="text-accent hover:underline">See the evidence →</Link>
          </p>
        </div>

        <div className="mt-12 grid gap-4 lg:grid-cols-5">
          {/* The one number that actually matters most gets its own
              scale, not a slot equal to "how many classes are
              tracked", a decorative ring behind the percentage
              reads as "this is a completion rate," reinforcing what
              the number means before anyone reads the label. */}
          {topTier && (
            <div className="relative flex flex-col justify-center overflow-hidden border border-border-strong bg-surface p-8 lg:col-span-2">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full border-[18px] opacity-[0.14]"
                style={{ borderColor: "#7C3AED" }}
              />
              <Target className="h-6 w-6 text-accent" strokeWidth={1.75} />
              <p className="relative mt-4 font-headline text-7xl leading-none text-ink sm:text-8xl lg:text-9xl">
                {Math.round(topTier.hitRate)}
                <span className="text-4xl sm:text-5xl">%</span>
              </p>
              <p className="mt-2 font-headline text-sm uppercase text-ink-tertiary">
                Blue Chip+ Tier Hit Rate
              </p>
              <p className="mt-3 max-w-xs text-sm leading-relaxed text-ink-tertiary">
                Across {topTier.sampleSize} resolved Elite/Blue Chip grades since 2010{formatInterval(topTier.hits, topTier.sampleSize) ? `, with a 95% range of ${formatInterval(topTier.hits, topTier.sampleSize)}` : ""}.
              </p>
              <p className="mt-2 max-w-xs text-xs leading-relaxed text-ink-tertiary">
                A historical group rate, not the chance any one player hits.
              </p>
            </div>
          )}

          <div className={`grid grid-cols-1 gap-px overflow-hidden border border-border bg-border sm:grid-cols-3 ${topTier ? "lg:col-span-3" : "lg:col-span-5"}`}>
            {secondaryItems.map((item) => (
              <div key={item.label} className="flex flex-col bg-surface p-6">
                <item.icon className="h-5 w-5 text-accent" strokeWidth={1.75} />
                <p className="mt-4 font-headline text-4xl leading-none text-ink">{item.value}</p>
                <p className="mt-1 font-headline text-sm uppercase text-ink-tertiary">{item.label}</p>
                <p className="mt-3 text-xs leading-relaxed text-ink-tertiary">{item.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </Container>
    </section>
  );
}
