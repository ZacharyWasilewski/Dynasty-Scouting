import { playerMetadata } from "@/lib/playerMetadata";
import { playerScoreStage } from "@/lib/scoreStage";
import { ShareLinkButton } from "@/components/ui/ShareLinkButton";
import { ComparePlayerLink } from "@/components/profile/ComparePlayerLink";
import { notFound } from "next/navigation";
import Link from "next/link";
import { getProspectById, getSheetSnapshot } from "@/lib/googleSheets";
import { SectionHeading } from "@/components/layout/SectionHeading";
import { ProfileHeader } from "@/components/profile/ProfileHeader";
import { ModelScoresSection } from "@/components/profile/ModelScoresSection";
import { DraftProjection } from "@/components/profile/DraftProjection";
import { PlayerComparison } from "@/components/profile/PlayerComparison";
import { computeDraftProjection, type DraftProjectionResult } from "@/lib/draftProjection";
import { findSimilarProspects } from "@/lib/similarProspects";
import { computeHitRateByPositionAndTier } from "@/lib/analytics";
import { TIER_DEFINITIONS } from "@/lib/tiers";
import { getDDScore, type LeagueFormat } from "@/lib/ddScore";
import { applyFormatAdjustment } from "@/lib/formatAdjustment";
import { getWatchlistPopularity } from "@/lib/watchlistPopularity";
import { ProfileTabsProvider } from "@/components/profile/ProfileTabsContext";
import { CollegeStatsSection } from "@/components/profile/CollegeStatsSection";
import { getCollegeStats } from "@/lib/collegeStats";
import { statsPositionFor } from "@/lib/collegeStatsModel";
import { ProfileTabPanel } from "@/components/profile/ProfileTabPanel";
import type { Position, Prospect } from "@/types/prospect";

// Player profiles are always rendered dynamically from the canonical sheet
// snapshot. The league-format toggle remains client-side, but the underlying
// prospect, class pool, ranks, hit rates, comparisons, and projection are all
// produced from one live snapshot for each server render.
export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function generateMetadata({ params, searchParams }: {
  params: { id: string };
  searchParams: { format?: string | string[] };
}) {
  const prospect = await getProspectById(params.id);
  if (!prospect) notFound();
  const format = typeof searchParams.format === "string" ? searchParams.format : undefined;
  return playerMetadata(prospect, format);
}

// Class Rank / Position Rank — computed fresh here since none of the
// existing rank fields (prospect.rank, ddRank1QB, etc.) are actually
// scoped to a single class; every one of them ranks across the
// Real, confirmed bug: this used to always sort by ddScore1QB
// regardless of which format was actually selected, meaning Class
// Rank and Position Rank never updated when the format toggle
// changed — even though the DD Score and tier right next to them
// on the page did. Now accepts a format and sorts by that format's
// actual DD Score, computed for all 4 formats below so the page can
// show whichever one matches what's currently on screen.
function scoreForFormat(prospect: Prospect, format: LeagueFormat): number {
  if (prospect.hasDraftData === true) return getDDScore(prospect, format) ?? -Infinity;

  // Future/developmental classes do not have a Pre-Draft Score yet. The
  // profile intentionally uses Raw Score for those classes (currently 2028),
  // so class/position ranks must use that exact same format-adjusted score.
  const baseScore = prospect.draftClass === "2028" ? prospect.rawScore : prospect.preDraftScore;
  return applyFormatAdjustment(baseScore, prospect.position, format, prospect.draftClass === "2028" ? "raw" : "preDraft") ?? -Infinity;
}

function rankWithinPool(target: Prospect, pool: Prospect[], format: LeagueFormat): number | undefined {
  const ranked = pool.filter(p => Number.isFinite(scoreForFormat(p, format))).sort((a, b) => {
    const aScore = scoreForFormat(a, format);
    const bScore = scoreForFormat(b, format);
    return bScore - aScore || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
  });
  const idx = ranked.findIndex((p) => p.id === target.id);
  return idx === -1 ? undefined : idx + 1;
}

export default async function PlayerProfilePage({
  params,
}: {
  params: { id: string };
}) {
  // Read exactly one canonical snapshot for this entire profile render. The
  // previous Promise.all() performed two independently-versioned reads, which
  // made a refresh boundary capable of mixing a player object from snapshot N
  // with class pools from snapshot N+1. Every score, rank, tier, comparison,
  // and draft projection below now originates from this one snapshot.
  const snapshot = await getSheetSnapshot();
  const sheetData = snapshot.data;
  const allProspects = sheetData.prospects;
  const foundProspect = allProspects.find((p) => p.id === params.id);
  if (!foundProspect) notFound();
  // Explicit local narrowing keeps this file type-safe even in tooling that
  // does not load Next's `notFound(): never` declaration.
  const currentProspect: Prospect = foundProspect as Prospect;
  // Awaited like everything else on this page, but this is cheap in
  // practice: a cached, precomputed lookup (see
  // lib/watchlistPopularity.ts) rather than a live per-request
  // aggregation query, so it doesn't meaningfully add to render time.
  // A cold cache or DB hiccup already resolves to null internally,
  // which correctly just omits the stat rather than breaking the page.
  const watchlistPopularity = await getWatchlistPopularity(currentProspect.id);
  const weights = currentProspect.position in sheetData.subScoreWeights
    ? sheetData.subScoreWeights[currentProspect.position as "QB" | "RB" | "WR" | "TE"]
    : {};

  const similarProspects = findSimilarProspects(currentProspect, allProspects, weights, 5);

  const classPool = currentProspect.draftClass ? allProspects.filter((p) => p.draftClass === currentProspect.draftClass) : [];
  const positionPool = classPool.filter((p) => p.position === currentProspect.position);
  const RANK_FORMATS: LeagueFormat[] = ["1QB", "1QB_TEP", "SUPERFLEX", "SUPERFLEX_TEP"];
  const draftProjectionByFormat = {} as Record<LeagueFormat, DraftProjectionResult>;
  for (const fmt of RANK_FORMATS) {
    draftProjectionByFormat[fmt] = computeDraftProjection(currentProspect, allProspects, fmt);
  }
  const classRankByFormat: Record<string, { rank: number | undefined; total: number } | undefined> = {};
  const positionRankByFormat: Record<string, { rank: number | undefined; total: number } | undefined> = {};
  for (const fmt of RANK_FORMATS) {
    classRankByFormat[fmt] =
      classPool.length > 0 ? { rank: rankWithinPool(currentProspect, classPool, fmt), total: classPool.filter(p => Number.isFinite(scoreForFormat(p, fmt))).length } : undefined;
    positionRankByFormat[fmt] =
      positionPool.length > 0
        ? { rank: rankWithinPool(currentProspect, positionPool, fmt), total: positionPool.filter(p => Number.isFinite(scoreForFormat(p, fmt))).length }
        : undefined;
  }

  // Match the profile's score stage, position, tier and league format.
  const scoreStage = playerScoreStage(currentProspect);
  const tierNames = TIER_DEFINITIONS.map((t) => t.name);
  const hitRatesByFormatAndTier: Record<string, ReturnType<typeof computeHitRateByPositionAndTier>> = {
    "1QB": computeHitRateByPositionAndTier(allProspects, currentProspect.position as Position, { qbFormat: "1QB", tepFormat: "STANDARD" }, tierNames, scoreStage),
    "1QB_TEP": computeHitRateByPositionAndTier(allProspects, currentProspect.position as Position, { qbFormat: "1QB", tepFormat: "TEP" }, tierNames, scoreStage),
    SUPERFLEX: computeHitRateByPositionAndTier(allProspects, currentProspect.position as Position, { qbFormat: "SF", tepFormat: "STANDARD" }, tierNames, scoreStage),
    SUPERFLEX_TEP: computeHitRateByPositionAndTier(allProspects, currentProspect.position as Position, { qbFormat: "SF", tepFormat: "TEP" }, tierNames, scoreStage),
  };

  const collegeStatRows = statsPositionFor(currentProspect.position) ? await getCollegeStats(currentProspect.id).catch(() => []) : [];

  return (
    <main>
      <ProfileTabsProvider>
        <ProfileHeader
          prospect={currentProspect}
          classRankByFormat={classRankByFormat}
          positionRankByFormat={positionRankByFormat}
          hitRatesByFormatAndTier={hitRatesByFormatAndTier}
          watchlistPopularity={watchlistPopularity}
          hasCollegeStats={collegeStatRows.length > 0}
          subScoreWeights={weights}
        >
          {/* Passed as children specifically so these three panels'
              content lives inside the same card as the Overview panel
              and the sticky tab bar above them all — see ProfileHeader's
              own comment on the children prop for why. */}

          {/* SCORES — now format-aware; see ModelScoresSection's own
              comment for why this had to become a client component. */}
          <ProfileTabPanel id="progression">
            <ModelScoresSection prospect={currentProspect} classPool={classPool} />
          </ProfileTabPanel>

          {/* COLLEGE STATS: its own tab on phones; stacked below the scores on desktop. */}
          {collegeStatRows.length > 0 && (
            <ProfileTabPanel id="stats">
              <CollegeStatsSection prospect={currentProspect} rows={collegeStatRows} />
            </ProfileTabPanel>
          )}

          {/* RESEARCH CONTEXT — keep related decision-support modules in the
              same vertical neighborhood so the profile stays dense without
              turning every section into a giant standalone panel.
              p-4/p-5/p-7/p-8, matching the card's other in-card blocks —
              see ModelScoresSection's identical comment on this same
              padding choice. */}
          <div className="border-t border-border bg-void p-4 py-8 sm:p-5 lg:p-7 lg:py-9 xl:p-8">
            <div className="grid gap-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(420px,0.95fr)] lg:items-start">
              {similarProspects.length > 0 ? (
                <ProfileTabPanel id="comps">
                  <div id="similar-prospects" className="min-w-0 scroll-mt-[calc(var(--nav-offset)+56px)]">
                    <div className="flex flex-wrap items-end justify-between gap-4">
                      <SectionHeading
                        eyebrow="Comparison Tool"
                        title="Similar prospects"
                        description="The closest model matches at this position, weighted by how much each score matters."
                      />
                      <ComparePlayerLink
                        id={currentProspect.id}
                        className="shrink-0 text-[10px] text-accent hover:underline"
                      >
                        Compare →
                      </ComparePlayerLink>
                      <ShareLinkButton label="Share player" />
                    </div>
                    <div className="mt-5">
                      <PlayerComparison current={currentProspect} similar={similarProspects} allProspects={allProspects.filter(p => p.position === currentProspect.position)} weights={weights} />
                    </div>
                  </div>
                </ProfileTabPanel>
              ) : <div />}

              <ProfileTabPanel id="draft">
                <div id="draft-projection" className="min-w-0 scroll-mt-[calc(var(--nav-offset)+56px)]">
                  <DraftProjection projectionsByFormat={draftProjectionByFormat} />
                </div>
              </ProfileTabPanel>
            </div>
          </div>
        </ProfileHeader>
      </ProfileTabsProvider>
    </main>
  );
}
