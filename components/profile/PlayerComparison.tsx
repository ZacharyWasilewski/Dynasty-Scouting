"use client";

import { Monogram } from "@/components/ui/Monogram";
import { scoreAtStage, sharedScoreStage } from "@/lib/scoreStage";
import { DialogSurface } from "@/components/ui/DialogSurface";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "next/navigation";
import Image from "next/image";
import { X, Users, User, CheckCircle2, XCircle, MinusCircle, HelpCircle } from "@/components/ui/SiteIcons";
import { findSimilarProspects, isResolved } from "@/lib/similarProspects";
import { SchoolLogo } from "@/components/ui/SchoolLogo";
import { ComparisonPanel } from "@/components/comparison/ComparisonPanel";
import { getTierColor, getTierTextColor, getTierForStageScore, GOLD_TEXT } from "@/lib/tiers";
import { getDDScore, getDDTier, type LeagueFormat } from "@/lib/ddScore";
import { applyFormatAdjustment } from "@/lib/formatAdjustment";
import type { Prospect } from "@/types/prospect";

/** Small circular headshot for a comparison row — undrafted
 *  prospects don't have a real photo (see lib/playerPhotos.ts), so
 *  this falls back to the same generic silhouette used everywhere
 *  else on the site rather than leaving a blank gap. */
function ComparisonThumb({ prospect, size }: { prospect: Prospect; size: number }) {
  return (
    <div
      className="flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-border-strong bg-surface-raised"
      style={{ width: size, height: size }}
    >
      {prospect.photoUrl ? (
        <Image
          src={prospect.photoUrl}
          alt=""
          width={size}
          height={size}
          unoptimized
          className="h-full w-full object-cover"
        />
      ) : (
        <Monogram name={prospect.name} className="text-sm" />
      )}
    </div>
  );
}

/** Outcome marker showing how a comparable player actually panned out:
 *  green check = hit, red X = miss, gold minus = push (RP), grey question
 *  mark = too early to tell. Every comp gets one. */
function OutcomeIcon({ prospect }: { prospect: Prospect }) {
  if (prospect.hitMiss === "HIT" || prospect.hitMiss === "MISS") {
    const hit = prospect.hitMiss === "HIT";
    const label = hit ? "Hit: this player panned out" : "Miss: this player did not pan out";
    return (
      <span className={hit ? "text-riser" : "text-faller"} title={label} role="img" aria-label={label}>
        {hit ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
      </span>
    );
  }
  if (prospect.finish?.toUpperCase() === "RP") {
    const label = "Push: neither a hit nor a miss";
    return (
      <span style={{ color: GOLD_TEXT }} title={label} role="img" aria-label={label}>
        <MinusCircle className="h-4 w-4" />
      </span>
    );
  }
  const label = "Too early to tell";
  return (
    <span className="text-ink-tertiary" title={label} role="img" aria-label={label}>
      <HelpCircle className="h-4 w-4" />
    </span>
  );
}

export function PlayerComparison({
  current,
  similar,
  allProspects,
  weights = {},
  format: formatOverride,
}: {
  current: Prospect;
  similar: Prospect[];
  allProspects?: Prospect[];
  weights?: Record<string, number>;
  /** Used where there is no ?format= in the URL (the Mock Draft card). */
  format?: LeagueFormat;
}) {
  const [comparing, setComparing] = useState<Prospect | null>(null);
  // Real, confirmed mismatch this fixes: this used to read the
  // global sticky format preference (localStorage), while the
  // profile page's own format toggle right above it (ProfileHeader)
  // reads its format from the URL (?format=sf etc). Those are two
  // independent sources that can genuinely disagree — arriving here
  // via a direct link with ?format=sf, before ever having touched
  // the global toggle anywhere else on the site, would show
  // Superflex in the header but 1QB here. Now reads the exact same
  // URL param ProfileHeader does, so both are guaranteed to agree.
  const searchParams = useSearchParams();
  const formatParam = searchParams.get("format");
  const format: LeagueFormat = formatOverride ??
    (formatParam === "1qb" ? "1QB" :
    formatParam === "sf" ? "SUPERFLEX" :
    formatParam === "1qb-tep" ? "1QB_TEP" :
    formatParam === "sf-tep" ? "SUPERFLEX_TEP" :
    "SUPERFLEX");

  const dynamicSimilar = useMemo(
    () => allProspects
      ? findSimilarProspects(current, allProspects, weights, 5, format)
      : similar,
    [allProspects, current, weights, similar, format]
  );

  useEffect(() => {
    if (!comparing) return;
    const latest = dynamicSimilar.find((p) => p.id === comparing.id) ?? (current.id === comparing.id ? current : null);
    if (latest && latest !== comparing) setComparing(latest);
    if (!latest) setComparing(null);
  }, [current, dynamicSimilar, comparing]);

  if (dynamicSimilar.length === 0) return null;

  // Redundant with the `if (similar.length === 0) return null` above
  // (guarantees at least one entry), but noUncheckedIndexedAccess
  // means TS can't infer that through array destructuring — this is
  // the exact same class of bug that shipped once already this
  // session (an unguarded destructure from a known-non-empty array).
  const [featured, ...rest] = dynamicSimilar;
  if (!featured) return null;
  // Similar-prospect scores follow the comparison context. When the
  // current profile is pre-draft, every match is intentionally shown
  // with its Pre-Draft Score, even if that historical player has since
  // been drafted. That keeps the comparison apples-to-apples.
  const currentResolved = isResolved(current) === true;
  const featuredTier = currentResolved
    ? getDDTier(featured, format)
    : getTierForStageScore(scoreAtStage(featured, sharedScoreStage(current, featured), format), sharedScoreStage(current, featured));

  return (
    <div>
      {/* Always-visible key. The icons carry hover text on desktop, but phones
          have no hover, so the meaning is printed where first-time users can
          read it. */}
      <ul aria-label="Outcome key" className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-secondary">
        <li className="flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-riser" aria-hidden="true" />Hit</li>
        <li className="flex items-center gap-1.5"><XCircle className="h-4 w-4 text-faller" aria-hidden="true" />Miss</li>
        <li className="flex items-center gap-1.5"><MinusCircle className="h-4 w-4" style={{ color: GOLD_TEXT }} aria-hidden="true" />Push</li>
        <li className="flex items-center gap-1.5"><HelpCircle className="h-4 w-4 text-ink-tertiary" aria-hidden="true" />Too early to tell</li>
      </ul>
      {/* The closest match gets real visual emphasis — a full-width
          row of its own, not just first-in-a-grid, while the
          remaining matches stay compact underneath. All three were
          previously treated identically, which doesn't actually
          communicate that this is a ranked list. */}
      {featured && (
        <button
          onClick={() => setComparing(featured)}
          className="group flex w-full items-center justify-between gap-4 border border-border-strong bg-surface p-5 text-left transition-colors duration-150 hover:border-accent/40 hover:bg-surface-raised"
        >
          <div className="flex min-w-0 items-center gap-3">
            <ComparisonThumb prospect={featured} size={48} />
            <div className="min-w-0">
              <span className="font-headline text-sm uppercase text-accent">Closest Match</span>
              <p className="mt-1 truncate font-headline text-xl uppercase leading-tight text-ink group-hover:text-accent">
                {featured.name}
              </p>
              <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-ink-tertiary">
                <SchoolLogo url={featured.schoolLogoUrl} size={12} /> {featured.school ?? "—"} ·{" "}
                {featured.draftClass ?? "—"}
              </p>
            </div>
          </div>
          <span className="flex shrink-0 items-center gap-2">
            <OutcomeIcon prospect={featured} />
            <span
              className="font-headline text-3xl leading-none"
              style={{ color: featuredTier ? getTierTextColor(featuredTier) : undefined }}
            >
              {scoreAtStage(featured, sharedScoreStage(current, featured), format)?.toFixed(1) ?? "—"}
            </span>
          </span>
        </button>
      )}

      {rest.length > 0 && (
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {rest.map((p) => {
          // Scores follow the current player's comparison regime, not the
          // matched player's present-day draft status. For a pre-draft
          // profile, historical matches intentionally show their
          // Pre-Draft Scores so both players are compared at the same
          // stage of the model.
          const score = scoreAtStage(p, sharedScoreStage(current, p), format);
          // Keep the score color on the same comparison basis as the
          // number itself.
          const rowTier = currentResolved ? getDDTier(p, format) : getTierForStageScore(score, sharedScoreStage(current, p));
          return (
            <button
              key={p.id}
              onClick={() => setComparing(p)}
              className="group flex items-center justify-between gap-3 border border-border bg-surface p-4 text-left transition-colors duration-150 hover:border-accent/40 hover:bg-surface-raised"
            >
              <div className="flex min-w-0 items-center gap-3">
                <ComparisonThumb prospect={p} size={36} />
                <div className="min-w-0">
                  <p className="truncate font-medium text-ink group-hover:text-accent">{p.name}</p>
                  <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-ink-tertiary">
                    <SchoolLogo url={p.schoolLogoUrl} size={12} /> {p.school ?? "—"} · {p.draftClass ?? "—"}
                  </p>
                </div>
              </div>
              <span className="flex shrink-0 items-center gap-2">
                <OutcomeIcon prospect={p} />
                <span
                  className="font-mono text-sm font-semibold"
                  style={{ color: rowTier ? getTierTextColor(rowTier) : undefined }}
                >
                  {score?.toFixed(1) ?? "—"}
                </span>
              </span>
            </button>
          );
        })}
        </div>
      )}

      {/* Portaled to <body> so it also works inside another dialog (the
          Mock Draft player card), whose scroll box would otherwise trap it. */}
      {comparing && typeof document !== "undefined" && createPortal(
        <DialogSurface onClose={() => setComparing(null)} aria-label="Player comparison"  className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-void/80 backdrop-blur-sm" onClick={() => setComparing(null)} />
          <div className="relative z-10 max-h-[85dvh] overflow-y-auto w-full max-w-lg border border-border-strong bg-surface p-6 shadow-xl sm:p-8">
            <button
              onClick={() => setComparing(null)}
              className="absolute right-4 top-4 text-ink-tertiary transition-colors duration-150 hover:text-ink"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-2 text-accent">
              <Users className="h-4 w-4" strokeWidth={1.75} />
              <span className="font-headline text-sm uppercase">Comparison</span>
            </div>

            <div className="mt-4">
              <ComparisonPanel current={current} other={comparing} format={format} />
            </div>
          </div>
        </DialogSurface>,
        document.body,
      )}
    </div>
  );
}
