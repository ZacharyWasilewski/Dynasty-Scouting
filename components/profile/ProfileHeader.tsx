"use client";

import { playerScoreStage, scoreAtStage, tierHistoryLabel } from "@/lib/scoreStage";
import { describeOutcome } from "@/lib/outcomeLabels";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useEffect, type ReactNode } from "react";
import { CheckCircle2, XCircle, MinusCircle, HelpCircle, ArrowLeft, BookOpen, ArrowRight } from "@/components/ui/SiteIcons";
import { cn } from "@/lib/utils";
import { inSiteFrom, backLabelFor } from "@/lib/inSiteNav";
import { Badge } from "@/components/ui/Badge";
import { TierBadge } from "@/components/rankings/TierBadge";
import { TierHitRateInfo } from "@/components/profile/TierHitRateInfo";
import { ScoreRing, ScoreInfo } from "@/components/profile/ScoreRing";
import { GradeDisplay } from "@/components/profile/GradeDisplay";
import { SubScoreRadar } from "@/components/profile/SubScoreRadar";
import { DecisionSignals } from "@/components/profile/DecisionSignals";
import { subScoreCaption } from "@/lib/subScoreCaption";
import { getTierColor, getTierTextColor, getTierForScore, getOpportunityColor, qualitativeLabelForPercentile, GOLD_TEXT } from "@/lib/tiers";
import { subScoreSlug, subScoreDescription } from "@/lib/methodologySlugs";
import { formatScore } from "@/lib/formatNumber";
import { ShareLinkButton } from "@/components/ui/ShareLinkButton";
import { WatchlistButton } from "@/components/watchlist/WatchlistButton";
import { getGlobalFormat, reportFormatUsed } from "@/lib/globalFormat";
import { FORMAT_QUERY_PARAM } from "@/lib/playerLinks";
import { applyFormatAdjustment } from "@/lib/formatAdjustment";
import { useProfileTabs } from "@/components/profile/ProfileTabsContext";
import { ProfileTabPanel } from "@/components/profile/ProfileTabPanel";
import { InPageAnchor } from "@/components/ui/InPageAnchor";
import { forceHeaderCollapse } from "@/lib/programmaticScroll";
import type { Prospect } from "@/types/prospect";
import type { TierHitRateDatum } from "@/lib/analytics";
import { isGenerationalScore } from "@/lib/scoreDisplay";
import { ToggleGroup, ToggleButton } from "@/components/ui/ToggleGroup";
import { routePrefetch } from "@/lib/prefetchPolicy";

const FORMAT_OPTIONS = [
  { value: "1QB", label: "1 QB" },
  { value: "SUPERFLEX", label: "Superflex" },
] as const;

export function ProfileHeader({
  prospect,
  classRankByFormat,
  positionRankByFormat,
  hitRatesByFormatAndTier,
  watchlistPopularity,
  hasCollegeStats = false,
  subScoreWeights = {},
  children,
}: {
  prospect: Prospect;
  /** Class Rank / Position Rank precomputed for all 4 league
   *  formats — real, previously-reported bug: these used to always
   *  reflect the 1QB format regardless of the toggle below, so
   *  changing formats would update the DD Score and tier but leave
   *  the rank numbers stale and inconsistent with them. */
  classRankByFormat?: Record<string, { rank: number | undefined; total: number } | undefined>;
  positionRankByFormat?: Record<string, { rank: number | undefined; total: number } | undefined>;
  /** Every tier's historical hit rate for this player's position,
   *  precomputed for all 4 league formats — this component looks up
   *  whichever [format][tier] combination is actually active
   *  (selectedFormat, derived from the toggle below) client-side,
   *  rather than a single value that could go stale or mismatch as
   *  soon as someone changes the format toggle. */
  hitRatesByFormatAndTier: Record<string, TierHitRateDatum[]>;
  /** Null whenever it shouldn't be shown at all — either the
   *  site-wide sample is too small to be meaningful, or this specific
   *  player's own count is too small — see
   *  lib/watchlistPopularity.ts's own thresholds. Never render a "0%"
   *  fallback for null; that would imply a real, checked number
   *  rather than "not enough data yet." */
  watchlistPopularity?: number | null;
  /** Shows the Stats tab; false for positions without a layout or players with no stored college stats. */
  hasCollegeStats?: boolean;
  subScoreWeights?: Record<string, number>;
  /** Progression/Comps/Draft panel content — rendered inside this
   *  same card, after the Overview panel, specifically so the sticky
   *  tab bar's containing block spans the full height of all four
   *  panels combined, not just ProfileHeader's own section. Without
   *  this, the tab bar only stayed pinned while scrolling through
   *  Overview (whose content lives inside this component) and
   *  disappeared entirely once scrolled into Progression/Comps/Draft
   *  — their content used to live in sibling sections rendered by
   *  page.tsx *after* this component's own section had already
   *  closed, which is outside any single element position: sticky
   *  can stay pinned against. */
  children?: ReactNode;
}) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const { activeTab, setActiveTab } = useProfileTabs();
  // The league-format toggle is read client-side, not server-side —
  // every prospect already has all 4 format variants precomputed
  // (ddScore1QB / ddScoreSuperflex / etc.), so picking between them
  // here never needs a live server round-trip, and critically never
  // forces the page itself into dynamic (per-request) rendering the
  // way reading searchParams in the server component would.
  const router = useRouter();
  const pathname = usePathname();
  // Where this profile was opened from, if from another page on the site.
  // Read after mount: sessionStorage doesn't exist during server render.
  const [backFrom, setBackFrom] = useState<string | undefined>(undefined);
  useEffect(() => {
    setBackFrom(inSiteFrom(pathname));
  }, [pathname]);
  const searchParams = useSearchParams();
  const formatParam = searchParams.get("format");

  const selectedFormat: "1QB" | "1QB_TEP" | "SUPERFLEX" | "SUPERFLEX_TEP" =
    formatParam === "1qb" ? "1QB" :
    formatParam === "sf" ? "SUPERFLEX" :
    formatParam === "1qb-tep" ? "1QB_TEP" :
    formatParam === "sf-tep" ? "SUPERFLEX_TEP" :
    "SUPERFLEX";

  const ddScore =
    selectedFormat === "1QB" ? prospect.ddScore1QB :
    selectedFormat === "1QB_TEP" ? prospect.ddScore1QBTEP :
    selectedFormat === "SUPERFLEX" ? prospect.ddScoreSuperflex :
    prospect.ddScoreSuperflexTEP;
  const isDrafted = prospect.hasDraftData === true;
  const outcome = describeOutcome(prospect.finish);
  // A devy prospect has no ddScoreXXX yet (that field only exists
  // once someone's actually drafted) — without this fallback, the
  // primary score on the whole page just renders a literal "—" for
  // every undrafted player, a real functional gap, not just a
  // labeling one.
  const usesRawScore = playerScoreStage(prospect) === "raw";
  // 6'2" / 215 lbs — only ever rendered when at least one is present;
  // undefined means neither Sleeper nor ESPN had a value for this
  // specific player, never a placeholder or an estimate.
  const bioLabel =
    prospect.heightIn || prospect.weightLbs
      ? [
          prospect.heightIn ? `${Math.floor(prospect.heightIn / 12)}'${prospect.heightIn % 12}"` : null,
          prospect.weightLbs ? `${prospect.weightLbs} lbs` : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : null;
  const displayScore = ddScore ?? (!isDrafted ? applyFormatAdjustment(usesRawScore ? prospect.rawScore : prospect.preDraftScore, prospect.position, selectedFormat, usesRawScore ? "raw" : "preDraft") : undefined);

  // Keep the initial score static, but animate the number whenever the active
  // league format changes it. This makes a format switch feel intentional
  // without replaying the animation on every render.
  const [animatedScore, setAnimatedScore] = useState<number | undefined>(displayScore);
  useEffect(() => {
    if (typeof displayScore !== "number" || !Number.isFinite(displayScore)) {
      setAnimatedScore(displayScore);
      return;
    }

    setAnimatedScore((current) => {
      if (typeof current !== "number" || !Number.isFinite(current) || Math.abs(current - displayScore) < 0.01) return displayScore;
      return current;
    });

    let frame = 0;
    let start: number | null = null;
    const from = typeof animatedScore === "number" && Number.isFinite(animatedScore) ? animatedScore : displayScore;
    const duration = 650;

    const tick = (timestamp: number) => {
      if (start === null) start = timestamp;
      const progress = Math.min(1, (timestamp - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setAnimatedScore(from + (displayScore - from) * eased);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };

    if (Math.abs(from - displayScore) >= 0.01) frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayScore]);

  const tierFromField =
    selectedFormat === "1QB" ? prospect.tier1QB :
    selectedFormat === "1QB_TEP" ? prospect.tier1QBTEP :
    selectedFormat === "SUPERFLEX" ? prospect.tierSuperflex :
    prospect.tierSuperflexTEP;
  // Same gap as displayScore above — a devy prospect has no tierXXX
  // field either, so without this fallback the tier badge and the
  // plain-language sentence below both silently disappear for every
  // undrafted player. preDraftScore isn't format-specific (it's a
  // single number regardless of league format), so deriving a tier
  // straight from displayScore here is correct and consistent with
  // how the rest of the site already treats it (see
  // getDisplayedPreDraftScore in lib/prospects.ts).
  const tier = tierFromField ?? (!isDrafted ? getTierForScore(displayScore) : undefined);
  // The one entry from the precomputed 8-tier lookup that actually
  // matches whatever's on screen right now — re-derived here (not
  // just once on mount) so it correctly updates if the format toggle
  // changes which tier applies.
  const tierHitRate = tier ? hitRatesByFormatAndTier[selectedFormat]?.find((t) => t.tier === tier) : undefined;
  const classRank = classRankByFormat?.[selectedFormat];
  const positionRank = positionRankByFormat?.[selectedFormat];
  const hasTierHitRate = tierHitRate?.hitRate !== null && tierHitRate?.hitRate !== undefined && tierHitRate.count > 0;

  const setFormat = (nextFormat: "1QB" | "1QB_TEP" | "SUPERFLEX" | "SUPERFLEX_TEP") => {
    const params = new URLSearchParams(searchParams.toString());
    if (nextFormat === "SUPERFLEX") params.set("format", "sf");
    else if (nextFormat === "1QB") params.set("format", "1qb");
    else if (nextFormat === "1QB_TEP") params.set("format", "1qb-tep");
    else params.set("format", "sf-tep");
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    reportFormatUsed(nextFormat);
  };

  // Same sticky cross-page format preference every other listing page
  // uses (lib/globalFormat), applied here only once, right after
  // mount, and only when there's no explicit ?format= in the URL
  // (an incoming link always wins). Deferred to an effect rather than
  // read during the initial render so the very first paint matches
  // what the server rendered — otherwise a Superflex preference would
  // cause a visible hydration flash of mismatched content.
  useEffect(() => {
    if (formatParam) return;
    const preferred = getGlobalFormat();
    if (preferred !== "SUPERFLEX") {
      // Adopt the saved preference in the URL without re-saving it.
      const params = new URLSearchParams(searchParams.toString());
      params.set("format", FORMAT_QUERY_PARAM[preferred]);
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isSuperflex = selectedFormat === "SUPERFLEX" || selectedFormat === "SUPERFLEX_TEP";
  const isTEP = selectedFormat === "1QB_TEP" || selectedFormat === "SUPERFLEX_TEP";

  const numericScores = (prospect.subScores ?? [])
    .filter((s): s is { label: string; value: number; text?: string; isElite?: boolean } => s.value !== undefined)
    .map((s) => ({ label: s.label, value: s.value }));

  // Model Summary shows every stage that exists for the player. A 2027/developmental
  // prospect can have both a Raw and a Pre-Draft score, even though the latter
  // is the score currently used for ranking; hiding Raw made the score path
  // look incomplete. Keep the final DD/O.I.S. stages blank until draft data
  // exists rather than copying a pre-draft value under a later-stage label.
  const rankingScoreLabel = isDrafted
    ? "Dynasty Database Score"
    : usesRawScore
      ? "Raw Score"
      : "Pre-Draft Score";

  const rawSummaryScore = applyFormatAdjustment(prospect.rawScore, prospect.position, selectedFormat, "raw");
  const summaryRows = [
    ["Raw Score", rawSummaryScore],
    ["Pre-Draft Score", !isDrafted && !usesRawScore ? displayScore : (isDrafted ? applyFormatAdjustment(prospect.preDraftScore, prospect.position, selectedFormat) : undefined)],
    ["O.I.S. Score", isDrafted ? applyFormatAdjustment(prospect.opportunityScore, prospect.position, selectedFormat, "opportunity") : undefined],
    // Same value the Class Progression panel shows for this stage, so both
    // panels on the page list the same five stages.
    ["Positional Score", isDrafted ? scoreAtStage(prospect, "positional", selectedFormat) : undefined],
    ["Dynasty Database Score", isDrafted ? displayScore : undefined],
  ].map(([label, value]) => ({
    label: String(label),
    value: typeof value === "number" && Number.isFinite(value) ? value : undefined,
    highlighted: String(label) === rankingScoreLabel,
  }));

  return (
    <section className="border-b border-border bg-grid-columns py-3 sm:py-5 lg:py-7">
      <div className="mx-auto w-full max-w-[1840px] px-3 sm:px-5 lg:px-8 xl:px-10">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <Link
            href={backFrom ?? "/players"} prefetch={routePrefetch(backFrom ?? "/players")}
            onClick={(event) => {
              // Reached from another page on this site: step back to it exactly
              // as it was (filters, sort, page, format and scroll position).
              if (backFrom && window.history.length > 1) {
                event.preventDefault();
                router.back();
              }
            }}
            className="flex w-fit items-center gap-1.5 text-xs sm:text-[11px] text-ink-tertiary transition-colors hover:text-accent"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {/* "Back" alone below sm: to leave the format toggle beside it room at 320px. */}
            <span className="sm:hidden">Back</span>
            <span className="hidden sm:inline">{backLabelFor(backFrom)}</span>
          </Link>

          {/* Moved here from inside the identity card, on request —
              sitting between the player's name/school line and the
              score, it read as a control interrupting the two things
              someone actually wants to look at. As a page-level
              utility next to Back to Players (the same category of
              control: "how you're viewing this page," not part of
              the player's own information), the name → score → tier
              reading order underneath is no longer broken up by it. */}
          <div className="flex items-center gap-2 md:hidden">
            <ToggleGroup
              ariaLabel="League format"
              options={FORMAT_OPTIONS}
              value={isSuperflex ? "SUPERFLEX" : "1QB"}
              onChange={(value) => setFormat(value === "SUPERFLEX" ? (isTEP ? "SUPERFLEX_TEP" : "SUPERFLEX") : (isTEP ? "1QB_TEP" : "1QB"))}
            />
            <ToggleButton pressed={isTEP} onClick={() => setFormat(isSuperflex ? (isTEP ? "SUPERFLEX" : "SUPERFLEX_TEP") : (isTEP ? "1QB" : "1QB_TEP"))}>TEP</ToggleButton>
          </div>

          <div className="hidden flex-wrap gap-2 md:flex">
            <ToggleGroup
              ariaLabel="League format"
              options={FORMAT_OPTIONS}
              value={isSuperflex ? "SUPERFLEX" : "1QB"}
              onChange={(value) => setFormat(value === "SUPERFLEX" ? (isTEP ? "SUPERFLEX_TEP" : "SUPERFLEX") : (isTEP ? "1QB_TEP" : "1QB"))}
            />
            <ToggleButton pressed={isTEP} onClick={() => setFormat(isSuperflex ? (isTEP ? "SUPERFLEX" : "SUPERFLEX_TEP") : (isTEP ? "1QB" : "1QB_TEP"))}>TEP</ToggleButton>
          </div>
        </div>

        {/* overflow-hidden removed — it was silently breaking the tab
            bar's `sticky` positioning below. Any ancestor with an
            overflow value other than visible becomes the containing
            block sticky positions against, so the bar was "sticking"
            relative to this card (which itself scrolls with the
            page) instead of the viewport — it looked like sticky
            wasn't working at all, when actually it was working
            against the wrong box. Safe to drop here: the only content
            that ever needed clipping to this card's rounded corners
            (the player photo) already has its own separate
            overflow-hidden wrapper a few lines down, and everything
            else in the card is inset from the edges by its own
            padding, not flush against them. */}
        <div className="rounded-2xl border border-border bg-surface/80 shadow-[0_16px_50px_rgba(15,23,42,0.06)]">
          {/* Dense dossier hero — deliberately capped and grouped like the approved reference. */}
          <div className="grid gap-3 p-4 sm:gap-5 sm:p-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(420px,0.95fr)] lg:gap-8 lg:p-7 xl:p-8">
            {/* Was minmax(500px, ...) — at a real reported width around
                1000-1050px (just past the lg: breakpoint, a genuinely
                awkward zone since desktop layouts are usually tuned
                for much wider viewports), that hard 500px floor forced
                the stat-box column wider than three short, left-
                aligned numbers actually need to look filled — visible
                as real empty space to the right of Tier Hit Rate, not
                inside any single box shrinking. 420px is closer to
                what three compact boxes actually need; the left
                column (photo/name/score) picks up the difference
                instead of losing it to unused whitespace on the right. */}
            {/* 104px, not the original 120px, at the base (mobile)
                size specifically — reclaims 16px for the name column,
                which only has ~160px to work with at the narrowest
                supported width (320px) once card padding and the gap
                are accounted for. A real if modest improvement to how
                often longer names need to wrap; sm: and up keep their
                original, already-comfortable sizes. */}
            {/* 152px at the base (mobile) size, matching what used
                to only kick in at sm: — the photo should have real
                visual presence, not just enough room to avoid
                crowding the name. A previous pass shrank this to
                104px specifically to widen the name column, but that
                traded away the wrong thing: a small photo reads as
                an afterthought. Longer names wrapping to two lines is
                fine and already handled — the line-height on the
                name was fixed for exactly that case — so the name
                column can afford to be narrower again. Using the same
                152px the sm: step already had rather than inventing
                a new one-off size for mobile specifically. */}
            <div className="grid grid-cols-[112px_minmax(0,1fr)] items-center gap-3 max-[374px]:grid-cols-[96px_minmax(0,1fr)] sm:grid-cols-[152px_minmax(0,1fr)] sm:items-center sm:gap-5 lg:grid-cols-[190px_minmax(0,1fr)] lg:gap-6">
              <div className="min-w-0">
                <div className="relative h-[112px] w-[112px] max-[374px]:h-[96px] max-[374px]:w-[96px] sm:h-[152px] sm:w-[152px] lg:h-[190px] lg:w-[190px]">
                  <div className="h-full w-full overflow-hidden rounded-xl border-2 bg-surface" style={{ borderColor: tier ? getTierColor(tier) : "var(--color-border-strong)" }}>
                    {prospect.photoUrl && !photoFailed ? (
                      <Image src={prospect.photoUrl} alt={prospect.name} width={240} height={240} className="h-full w-full object-cover object-top" unoptimized onError={() => setPhotoFailed(true)} />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center font-headline text-4xl tracking-tight sm:text-5xl" style={{ color: tier ? getTierTextColor(tier) : "var(--color-ink-tertiary)", backgroundColor: "var(--color-surface-raised)" }} aria-label={prospect.name}>{prospect.name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}</div>
                    )}
                  </div>
                  {prospect.schoolLogoUrl && (
                    <div className="absolute -bottom-2 -left-2 flex h-10 w-10 sm:h-11 sm:w-11 lg:h-12 lg:w-12 items-center justify-center rounded-lg border border-border-strong bg-surface p-1.5 shadow-sm">
                      <Image src={prospect.schoolLogoUrl} alt="" width={40} height={40} unoptimized className="h-full w-full object-contain" />
                    </div>
                  )}
                </div>

              </div>

              <div className="min-w-0 self-start">
                <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-1">
                  <h1 className="min-w-0 max-w-full break-words font-headline text-[28px] uppercase leading-[0.97] tracking-tight text-ink max-[374px]:text-[24px] sm:text-5xl lg:text-[56px]">
                    {prospect.name}
                  </h1>
                  <WatchlistButton prospectId={prospect.id} className="row-span-2 shrink-0 !m-0 border border-border bg-surface p-1.5 md:row-span-1 md:relative md:ml-auto" iconClassName="h-3.5 w-3.5" />
                  <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-secondary sm:text-sm">
                    <span className="font-mono font-semibold text-accent">{prospect.position}</span><span>·</span>{prospect.school ? <Link href={`/players?school=${encodeURIComponent(prospect.school)}`} prefetch={false} className="underline-offset-2 hover:text-accent hover:underline">{prospect.school}</Link> : <span>—</span>}
                    {prospect.draftClass && <><span>·</span><Link href={`/classes/${prospect.draftClass}?format=${selectedFormat === "1QB" ? "1qb" : selectedFormat === "1QB_TEP" ? "1qb-tep" : selectedFormat === "SUPERFLEX_TEP" ? "sf-tep" : "sf"}`} prefetch={false} className="font-data hover:text-accent">{prospect.draftClass}</Link></>}
                  </div>
                  {/* Its own line, styled smaller and more muted than
                      the identity row above — crammed onto that same
                      line, this pushed to a second wrapped line at
                      real widths anyway (reported directly: it read
                      as crowded), while competing at the same visual
                      weight as the player's actual identity. Giving
                      it dedicated space with clearly secondary
                      styling reads as supporting detail, not another
                      thing fighting for the same line. */}
                  {bioLabel && <p className="col-span-2 mt-0.5 font-data text-xs text-ink-tertiary">{bioLabel}</p>}
                </div>

                <div className="mt-2 flex flex-wrap items-end gap-x-3 gap-y-1 sm:mt-3">
                  <div
                    className="px-2 py-0.5"
                    style={isGenerationalScore(displayScore) ? { WebkitTextStroke: "1.5px #FACC15", paintOrder: "stroke fill" } : undefined}
                  >
                    {typeof animatedScore === "number" ? <div className="font-headline text-5xl leading-[0.78] tabular-nums sm:text-6xl" style={{ color: tier ? getTierTextColor(tier) : undefined }}>{animatedScore.toFixed(1)}</div> : <span className="inline-flex items-center rounded-full border border-border-strong px-3 py-1.5 text-sm font-semibold text-ink-secondary">Not yet scored</span>}
                  </div>
                  <div className="pb-1">
                    <div
                      className="inline-block px-1.5"
                      style={isGenerationalScore(displayScore) && tier === "Elite" ? { WebkitTextStroke: "1px #FACC15", paintOrder: "stroke fill" } : undefined}
                    >
                      {tier ? <div className="font-headline text-lg uppercase leading-none sm:text-xl" style={{ color: getTierTextColor(tier) }}>{tier}</div> : null}
                    </div>
                    <div className="mt-1 text-xs sm:text-[11px] text-ink-tertiary">{typeof animatedScore !== "number" ? "Not enough inputs yet" : isDrafted ? "Dynasty Database Score" : usesRawScore ? "Raw Score" : "Pre-Draft Score"}</div>
                  </div>
                </div>

              </div>
            </div>

            <div className="min-w-0 lg:pt-1">
              <div className="grid grid-cols-3 grid-rows-[auto_auto_auto] overflow-hidden rounded-xl border border-border bg-void/25">
                <div className="row-span-3 grid grid-rows-subgrid p-3 sm:p-4">
                  <p className="text-xs sm:text-[11px] text-ink-tertiary">Class Rank</p>
                  <p className="mt-1 font-headline text-2xl leading-none tabular-nums text-ink sm:text-3xl">{classRank?.rank ? `#${classRank.rank}` : "Unranked"}</p>
                  <p className="mt-1 text-xs sm:text-[11px] text-ink-tertiary">{classRank?.rank ? `${classRank.rank} of ${classRank.total} scored` : classRank?.total ? `Not yet scored · ${classRank.total} in class` : "Not yet scored"}</p>
                </div>
                <div className="row-span-3 grid grid-rows-subgrid border-l border-border p-3 sm:p-4">
                  <p className="text-xs sm:text-[11px] text-ink-tertiary">Position Rank</p>
                  <p className="mt-1 font-headline text-2xl leading-none text-ink sm:text-3xl">{positionRank?.rank ? `${prospect.position}${positionRank.rank}` : "—"}</p>
                  <p className="mt-1 text-xs sm:text-[11px] text-ink-tertiary">{positionRank?.total ?? "—"} in class</p>
                </div>
                <div className="row-span-3 grid grid-rows-subgrid border-l border-border p-3 sm:p-4">
                  <div className="flex items-center gap-1"><p className="text-xs sm:text-[11px] text-ink-tertiary"><span className="sm:hidden">Tier hit rate</span><span className="hidden sm:inline">{tierHistoryLabel(prospect)} Tier Hit Rate</span></p><TierHitRateInfo stage={tierHistoryLabel(prospect)} position={prospect.position} tier={tier} format={selectedFormat.replace("SUPERFLEX", "Superflex").replace("_TEP", " · TEP")} count={tierHitRate?.count ?? 0} hits={tierHitRate && tierHitRate.hitRate !== null ? Math.round(((tierHitRate.hitRate as number) / 100) * tierHitRate.count) : undefined} /></div>
                  <p className="mt-1 font-headline text-2xl leading-none tabular-nums sm:text-3xl" title={`Historical players at this position in the same ${tierHistoryLabel(prospect)} score tier and league format. HIT / (HIT + MISS); pushes and unresolved outcomes are excluded. This is a cohort rate, not an individual prediction.`} style={{ color: tier && hasTierHitRate ? getTierTextColor(tier) : undefined }}>{tier && hasTierHitRate && tierHitRate ? `${Math.round(tierHitRate.hitRate as number)}%` : "—"}</p>
                  <p className="mt-1 text-xs sm:text-[11px] text-ink-tertiary">{tier && hasTierHitRate && tierHitRate ? `${Math.round(((tierHitRate.hitRate as number) / 100) * tierHitRate.count)} of ${tierHitRate.count} hit${tierHitRate.count < 10 ? " · Small sample" : ""}` : "No resolved sample"}</p>
                </div>
              </div>
              {(prospect.finish || prospect.hitMiss) && (
                <div className="mt-3 flex items-center justify-between gap-4 rounded-xl border border-border bg-void/20 px-4 py-3">
                  <div><p className="text-xs sm:text-[11px] text-ink-tertiary">Early-Career Outcome</p><div className="mt-1.5">{outcome && <Badge tone="neutral">{outcome.label}</Badge>}{outcome?.seasons !== undefined && <p className="mt-1 text-[11px] text-ink-tertiary">After {outcome.seasons} season{outcome.seasons === 1 ? "" : "s"}{prospect.hitMiss !== "HIT" ? "; can still change" : ""}</p>}</div></div>
                  {/* hitMiss only ever holds HIT or MISS (never RP —
                      that's stored on `finish` instead, e.g. the
                      test fixture finish: "RP"), which is exactly
                      why RP/push outcomes never got their own icon
                      here before: this only checked hitMiss.
                      Reported directly. Matches RankingsTable's own
                      p.finish?.toUpperCase() === "RP" check for the
                      same value, and reuses the exact gold already
                      used for the Upside Shot tier rather than
                      introducing a second, different yellow. */}
                  {prospect.hitMiss ? (
                    <span className={cn("flex items-center gap-1.5 font-mono text-xs sm:text-[11px] font-semibold uppercase tracking-wide", prospect.hitMiss === "HIT" ? "text-riser" : "text-faller")}>{prospect.hitMiss === "HIT" ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}{prospect.hitMiss}</span>
                  ) : prospect.outcomePending ? (
                    <span className="flex items-center gap-1.5 font-mono text-xs sm:text-[11px] font-semibold uppercase tracking-wide text-ink-tertiary"><HelpCircle className="h-4 w-4" />Too early</span>
                  ) : prospect.finish?.toUpperCase() === "RP" ? (
                    <span className="flex items-center gap-1.5 font-mono text-xs sm:text-[11px] font-semibold uppercase tracking-wide" style={{ color: GOLD_TEXT }}><MinusCircle className="h-4 w-4" />RP</span>
                  ) : null}
                </div>
              )}
            </div>
          </div>

          <DecisionSignals subScores={prospect.subScores} />

          {/* Sticky once scrolled past, matching the same pattern
              already used for the Analytics quick-nav (top-[var(--nav-offset)]/
              z-40 = right below the main site nav, wherever that
              currently is — see globals.css's --nav-offset comment
              for why this isn't a hardcoded top-16). Solid bg-surface, not
              the bg-void/20 tint used elsewhere on this card — a
              pinned bar needs a guaranteed-opaque background so
              content scrolling underneath it doesn't show through;
              bg-void's opacity modifiers are unreliable (same root
              cause already fixed once on the mobile bottom tab bar).
              Paired with scroll-mt on each panel's target element
              below so clicking a tab scrolls its content to sit just
              below this bar rather than partly hidden behind it. */}
          <div id="profile-tab-bar" className="sticky top-[var(--nav-offset)] z-40 flex gap-5 overflow-x-auto border-b border-border bg-surface px-4 pr-10 text-left transition-[top] [mask-image:linear-gradient(90deg,#000_calc(100%-2.5rem),transparent)] [scrollbar-width:none] sm:px-6 sm:[mask-image:none] duration-300 [&::-webkit-scrollbar]:hidden [&>*]:shrink-0 [&>*]:whitespace-nowrap">
            {/* Scrolls sideways on small phones instead of widening the
                page (at 320px the five labels overflowed by ~11px). The
                right padding lets the last label scroll clear of the fade. */}
            {/* transition-[top] duration-300, matching the header's
                own max-height transition — top: var(--nav-offset)
                previously snapped to its new position the instant the
                variable changed, while the header itself was still
                300ms into growing or shrinking. Reported directly as
                "the player menu moves down instantly... leaves a gap
                in time where there's nothing there" — this bar and
                the header now animate on the same duration, so they
                move together instead of one outrunning the other. */}
            {/* border-b only, not border-y — the main nav above this
                (Navbar.tsx) already grows its own shadow once the page
                scrolls (its own transition-shadow), and that shadow was
                landing directly against this bar's top border once
                pinned, reading as a slightly messy double line right at
                the seam. One clean edge (the bottom, separating the bar
                from the content below it) instead. */}
            {/* Divider lines between cells + slightly darker inactive
                text (ink-tertiary → ink-secondary) — this used to read
                as a single strip of running text rather than four
                separate, tappable regions, and got missed entirely by
                a first-time visitor until they happened to tap it.
                Kept deliberately restrained per feedback: no icon, no
                pill/rounded-button styling, no color change beyond a
                touch more contrast — just enough segmentation that it
                reads as a tab bar rather than a caption. */}
            {([
              ["overview", "Overview", "Overview", "overview"],
              ["progression", "Progression", "Class Progression", "class-progression"],
              ...(hasCollegeStats ? ([["stats", "Stats", "College Stats", "college-stats"]] as const) : []),
              ["comps", "Comps", "Similar Prospects", "similar-prospects"],
              ["draft", "Draft", "Draft Projection", "draft-projection"],
            ] as const).map(([id, short, full, targetId]) => (
              <InPageAnchor
                key={targetId}
                targetId={targetId}
                extraOffsetId="profile-tab-bar"
                onBeforeScroll={() => {
                  setActiveTab(id);
                  // Forces the header to collapse before this tab's
                  // scroll starts, not after it lands — see
                  // programmaticScroll.ts's own comment on why that
                  // ordering is what actually matters here. Safe
                  // assumption specifically for this tab bar: every
                  // panel's content is reliably below the fold, so
                  // there's no real case where the header should stay
                  // expanded after tapping one of these.
                  forceHeaderCollapse();
                }}
                aria-current={activeTab === id ? "location" : undefined}
                className={cn(
                  "relative flex items-center px-0 py-4 text-xs font-medium text-ink-secondary hover:text-accent sm:py-3 sm:text-sm",
                  // Just the blue text, no underline/background — the
                  // divider lines between cells already give this bar
                  // its structure; the underline plus background swap
                  // on top of that was reported as looking heavier and
                  // worse than the plain inactive tabs, not better.
                  activeTab === id && "font-semibold text-accent after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-accent"
                )}
              >
                <span className="sm:hidden">{short}</span>
                <span className="hidden sm:inline">{full}</span>
              </InPageAnchor>
            ))}
          </div>

          <ProfileTabPanel id="overview">
            <div id="overview" className="grid gap-4 p-4 pt-4 scroll-mt-[calc(var(--nav-offset)+56px)] sm:p-5 lg:grid-cols-[0.82fr_1.28fr_0.9fr] lg:p-6">
              <div className="rounded-xl border border-border bg-void/15 p-4">
                <div className="mb-3 flex items-center justify-between gap-3"><p className="text-xs sm:text-[11px] font-semibold text-ink-secondary">Prospect Profile</p><span className="font-mono text-xs sm:text-[11px] text-ink-tertiary">Percentile · 0–100</span></div>
                {numericScores.length >= 3 ? <div className="flex min-h-[225px] items-center justify-center sm:min-h-[245px]"><SubScoreRadar points={numericScores} position={prospect.position} size={220} color={tier ? getTierColor(tier) : "#2563EB"} /></div> : <div className="flex min-h-[230px] items-center justify-center px-6 text-center"><div className="max-w-[260px]"><p className="text-sm font-semibold text-ink">No profile metrics yet</p><p className="mt-1.5 text-xs leading-relaxed text-ink-tertiary">Fewer than three profile inputs have been entered for this prospect, so there is nothing to chart yet.</p></div></div>}
              </div>

              <div className="rounded-xl border border-border bg-void/15 p-4">
                <p className="text-xs sm:text-[11px] font-semibold text-ink-secondary">Subscores</p>
                <div className="mt-3 grid gap-x-5 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                  {prospect.subScores?.map((score) => {
                    const color = score.isPending ? "var(--color-border-strong)" : score.value === 100 ? "#7C3AED" : score.isElite ? getTierColor("Blue Chip") : score.value !== undefined ? getTierColor(getTierForScore(score.value) ?? "Roster Clogger") : getOpportunityColor(prospect.position, score.text);
                    const numeric = score.value !== undefined && !score.isPending;
                    return <div key={score.label} className="flex items-center gap-2 border-b border-border py-2 last:border-b-0"><ScoreRing label="" value={score.value} text={score.text} size={48} decimals={0} color={color} /><div className="min-w-0 flex-1"><div className="flex items-center justify-between gap-2"><span className="flex min-w-0 items-center gap-1"><span className="truncate text-xs sm:text-[11px] text-ink-tertiary">{score.label}</span><ScoreInfo label={score.label} info={subScoreDescription(prospect.position, score.label)} infoHref={`/methodology#${subScoreSlug(prospect.position, score.label)}`} buttonClassName="shrink-0 text-ink-tertiary transition-colors duration-150 hover:text-accent" iconClassName="h-3 w-3" /></span><span className="text-xs sm:text-[11px] font-semibold text-ink">{score.isPending ? "TBD" : numeric ? qualitativeLabelForPercentile(score.value as number) : ""}</span></div>{numeric && <div className="mt-1 h-1 bg-border"><div className="h-full" style={{ width: `${score.value}%`, backgroundColor: color }} /></div>}{!score.isPending && subScoreCaption(prospect, score.label, subScoreWeights) && <p className="mt-1 text-[11px] text-ink-tertiary">{subScoreCaption(prospect, score.label, subScoreWeights)}</p>}</div></div>;
                  })}
                </div>
              </div>

              <div id="model-summary" className="rounded-xl border border-border bg-void/15 p-4">
                <div className="flex items-center justify-between gap-3"><p className="text-xs sm:text-[11px] font-semibold text-ink-secondary">Model Summary</p><ShareLinkButton label="Share player" /></div>
                <div className="mt-3 divide-y divide-border">
                  {summaryRows.map(({ label, value, highlighted }, index) => <div key={`${label}-${index}`} className="flex items-center justify-between gap-3 py-3 first:pt-0"><span className={cn("font-mono text-xs sm:text-[11px] uppercase tracking-wide", highlighted ? "text-accent" : "text-ink-tertiary")}>{label}</span><span className={cn("font-data text-sm font-semibold tabular-nums", highlighted ? "text-accent" : "text-ink")}>{formatScore(value)}</span></div>)}
                </div>
                <p className="mt-3 text-xs sm:text-[11px] leading-relaxed text-ink-tertiary">Each stage is scaled separately so its best player reads 100, so a score can differ between stages without the evaluation changing.</p>
              </div>
            </div>

            <Link href="/methodology" className="mx-4 mb-4 flex items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 transition-colors hover:border-accent/40 sm:mx-5 lg:mx-6 lg:mb-6">
              <BookOpen className="h-4 w-4 shrink-0 text-accent" /><span className="min-w-0 flex-1"><span className="block text-xs font-medium text-ink">What do these scores mean?</span><span className="mt-0.5 block text-xs sm:text-[11px] text-ink-tertiary">Learn how we calculate each score and what drives the model.</span></span><ArrowRight className="h-4 w-4 shrink-0 text-accent" />
            </Link>
          </ProfileTabPanel>

          {children}
        </div>
      </div>
    </section>
  );

}
