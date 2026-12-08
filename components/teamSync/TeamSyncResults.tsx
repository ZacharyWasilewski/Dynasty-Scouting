"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, ArrowRight } from "@/components/ui/SiteIcons";
import { SchoolLogo } from "@/components/ui/SchoolLogo";
import { Monogram } from "@/components/ui/Monogram";
import { ScoreInfo } from "@/components/profile/ScoreRing";
import { cn, ordinalSuffix } from "@/lib/utils";
import { getTierColor, getTierTextColor, GOLD_TEXT } from "@/lib/tiers";
import { getScoreForFormat, getTierForFormat, mockLeagueFormat, type MockQBFormat } from "@/lib/mockDraft";
import { playerHref } from "@/lib/playerLinks";
import type { DraftPlan, PlanPlayer, PlanTarget, PlanWaiver, PlanTradeTarget } from "@/lib/draftPlan";
import type { Prospect, Position, Tier } from "@/types/prospect";

export interface PositionNeed {
  position: Position;
  rosteredCount: number;
  totalValue: number;
  leagueAvgValue: number;
  percentile: number;
  needScore: number;
}

export interface NeedsResult {
  leagueName: string;
  teamName: string;
  format: MockQBFormat;
  teFormat: "STANDARD" | "TEP";
  needs: PositionNeed[];
  recommendations: { position: Position; need: PositionNeed; prospects: Prospect[] }[];
  overallGrade: { grade: string; percentile: number };
  moversAtNeeds: { id: string; name: string; position: string; school?: string; schoolLogoUrl?: string; score: number; delta: number }[];
  pickValue: number;
  pickPercentile: number;
  draftPlan?: DraftPlan | null;
}

const POSITION_COLOR: Record<string, string> = {
  QB: "#2563EB",
  RB: "#16A34A",
  WR: "#0EA5E9",
  TE: "#A855F7",
  PICKS: "#F59E0B",
};

// Letter-grade colors, each checked for 4.5:1 contrast on the light
// background (see the history in git for how these were tuned).
const GRADE_COLORS: Record<string, string> = {
  "A+": "#7C3AED",
  A: "#2563EB",
  "B+": "#15803D",
  B: "#2F6B4A",
  "C+": GOLD_TEXT,
  C: "#8A4A0A",
  "D+": "#B8460A",
  D: "#B8460A",
  F: "#B91C1C",
};

const CARD = "rounded-2xl border border-border bg-surface p-5 shadow-[0_16px_50px_rgba(15,23,42,0.06)] sm:p-6";
const EYEBROW = "text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-tertiary";

function joinList(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function kValue(n: number): string {
  return `${(n / 1000).toFixed(1)}k`;
}

function tierColor(tier: string | null | undefined): string {
  return tier ? getTierTextColor(tier as Tier) : "var(--color-ink-secondary)";
}

/** One-line read of the whole page. */
export function buildSummary(needs: PositionNeed[], pickPercentile: number): string {
  const strong = needs.filter((n) => n.percentile >= 66).sort((a, b) => b.percentile - a.percentile).map((n) => n.position);
  const lightest = [...needs].sort((a, b) => a.percentile - b.percentile)[0];
  const parts: string[] = [];
  if (strong.length > 0) parts.push(`Deep at ${joinList(strong)}.`);
  const gain: string[] = [];
  if (lightest && lightest.percentile < 66) gain.push(lightest.position);
  if (pickPercentile < 34) gain.push("draft picks");
  if (gain.length > 0) {
    const subject = joinList(gain);
    parts.push(`${subject.charAt(0).toUpperCase()}${subject.slice(1)} ${gain.length > 1 ? "are" : "is"} where you can gain ground.`);
  } else if (strong.length === needs.length) {
    parts.push("No weak spots on the roster.");
  }
  return parts.join(" ");
}

function GradeRing({ grade, percentile }: { grade: string; percentile: number }) {
  const size = 108;
  const stroke = 9;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const color = GRADE_COLORS[grade] ?? "var(--color-ink)";
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`Team grade ${grade}, ${ordinalSuffix(percentile)} percentile in your league`}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-surface-raised)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.max(2, Math.min(100, percentile)) / 100)}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center font-headline text-[44px] leading-none" style={{ color }} aria-hidden="true">
        {grade}
      </span>
    </div>
  );
}

function Avatar({ player, size, borderColor }: { player: { name: string; photoUrl?: string }; size: number; borderColor?: string }) {
  return (
    <div
      className="relative shrink-0 overflow-hidden rounded-full border-2"
      style={{ width: size, height: size, borderColor: borderColor ?? "var(--color-border-strong)" }}
    >
      {player.photoUrl ? (
        <Image src={player.photoUrl} alt="" width={size} height={size} unoptimized className="h-full w-full object-cover" />
      ) : (
        <Monogram name={player.name} className={size >= 60 ? "text-2xl" : size >= 44 ? "text-base" : "text-sm"} />
      )}
    </div>
  );
}

type Tone = "good" | "mid" | "bad" | "neutral";
const TONE: Record<Tone, string> = {
  good: "bg-riser/10 text-riser",
  mid: "bg-[rgba(138,103,0,0.12)] text-[#8A6700]",
  bad: "bg-faller/10 text-faller",
  neutral: "bg-surface-raised text-ink-secondary",
};

function Chip({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold", TONE[tone])}>
      {children}
    </span>
  );
}

function availabilityChip(pct: number) {
  if (pct >= 70) return <Chip tone="good">Likely there</Chip>;
  if (pct >= 30) return <Chip tone="mid">{pct}% chance</Chip>;
  return <Chip tone="bad">{pct}% chance</Chip>;
}

function PlayerRow({
  player,
  href,
  chip,
  rank,
}: {
  player: PlanPlayer;
  href: string;
  chip?: React.ReactNode;
  rank?: number;
}) {
  const color = tierColor(player.tier);
  return (
    <Link
      href={href}
      prefetch={false}
      className="flex items-center gap-3 border-t border-border py-3 transition-colors duration-150 hover:bg-surface-raised/60 active:bg-surface-raised/60"
    >
      {rank !== undefined && <span className="w-4 shrink-0 font-headline text-lg text-ink-tertiary">{rank}</span>}
      <Avatar player={player} size={44} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-headline text-lg uppercase leading-none text-ink">{player.name}</p>
        <p className="mt-1 flex min-w-0 items-center gap-1 truncate font-mono text-[11px] text-ink-tertiary">
          {player.position}
          {player.school && (
            <>
              {" · "}
              <SchoolLogo url={player.schoolLogoUrl} size={11} /> {player.school}
            </>
          )}
          {player.tier && (
            <>
              {" · "}
              <span style={{ color }}>{player.tier}</span>
            </>
          )}
        </p>
        {chip && <div className="mt-1.5">{chip}</div>}
      </div>
      <span className="shrink-0 font-headline text-2xl leading-none" style={{ color }}>
        {player.score !== null ? player.score.toFixed(1) : "—"}
      </span>
    </Link>
  );
}

function fromRecommendation(p: Prospect, result: NeedsResult): PlanPlayer {
  const score = getScoreForFormat(p, result.format, result.teFormat);
  return {
    id: p.id,
    name: p.name,
    position: p.position,
    school: p.school,
    schoolLogoUrl: p.schoolLogoUrl,
    photoUrl: p.photoUrl,
    score: score === undefined ? null : score,
    tier: getTierForFormat(p, result.format, result.teFormat) ?? null,
    scoreKind: p.hasDraftData === true ? "DD" : "PD",
  };
}

function SLOT_NOTE(plan: DraftPlan): string {
  switch (plan.slotSource) {
    case "sleeper":
      return "Draft order from Sleeper";
    case "final":
      return "Slots from last season’s final standings";
    case "current":
      return "Slots projected from current standings";
    default:
      return "Draft order isn’t set yet, so odds average over every possible slot";
  }
}

function heroLine(label: string, pct: number): string {
  if (pct >= 70) return `Still on the board at ${label} in most simulated drafts.`;
  if (pct >= 50) return `There at ${label} in about ${pct}% of simulated drafts.`;
  return `A coin flip at ${label}: there in ${pct}% of simulated drafts.`;
}

function FullTargets({ result, href }: { result: NeedsResult; href: (id: string) => string }) {
  if (result.recommendations.length === 0) {
    return <p className="mt-3 text-sm text-ink-secondary">Every position on your roster is at the 66th percentile or better in this league.</p>;
  }
  return (
    <div className="mt-2 space-y-5">
      {result.recommendations.map((group) => (
        <div key={group.position}>
          <p className="flex items-center gap-2 pt-2 text-sm font-semibold text-ink">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: POSITION_COLOR[group.position] }} />
            {group.position}
            <span className="font-mono text-[11px] font-normal text-ink-tertiary">{ordinalSuffix(group.need.percentile)} percentile in your league</span>
          </p>
          <div className="mt-1">
            {group.prospects.map((p, i) => (
              <PlayerRow key={p.id} player={fromRecommendation(p, result)} href={href(p.id)} rank={i + 1} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function SeeAll({ result, href, label }: { result: NeedsResult; href: (id: string) => string; label: string }) {
  const [open, setOpen] = useState(false);
  if (result.recommendations.length === 0) return null;
  return (
    <div className="mt-2 border-t border-border">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between py-3.5 text-sm font-semibold text-accent"
      >
        {open ? "Hide full target list" : label}
        <ArrowRight className={cn("h-4 w-4 transition-transform duration-150", open && "rotate-90")} />
      </button>
      {open && <FullTargets result={result} href={href} />}
    </div>
  );
}

function WaiverList({ waivers, href, limit }: { waivers: PlanWaiver[]; href: (id: string) => string; limit: number }) {
  return (
    <div className="mt-1">
      {waivers.slice(0, limit).map((w) => (
        <PlayerRow
          key={w.id}
          player={w}
          href={href(w.id)}
          chip={
            w.freeAgent ? <Chip tone="good">Free agent in your league</Chip>
              : (w.undraftedPct ?? 0) >= 90 ? <Chip tone="good">Almost always undrafted</Chip>
              : <Chip tone="mid">Undrafted in {w.undraftedPct}% of sims</Chip>
          }
        />
      ))}
    </div>
  );
}

function tradeChip(t: PlanTradeTarget) {
  if (!t.usualRange || t.undraftedPct >= 50) return <Chip tone="neutral">Often undrafted</Chip>;
  return <Chip tone="neutral">{t.usualRange.includes("–") ? `Usually ${t.usualRange}` : `Usually goes ${t.usualRange}`}</Chip>;
}

function PickPills({ plan }: { plan: DraftPlan }) {
  const seasons = plan.noPicksIn.length > 0 && plan.picks.length === 0 ? plan.noPicksIn : [plan.season];
  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-0.5 text-xs text-ink-tertiary">{plan.picks.length > 0 ? `Your ${plan.season} picks` : "Your picks"}</span>
        {plan.picks.length === 0 ? (
          <span className="rounded-full border border-border-strong px-2.5 py-0.5 text-[11px] font-semibold text-ink-tertiary">No {seasons.join(" or ")} picks</span>
        ) : (
          <>
            {plan.picks.map((p, i) => (
              <span key={i} className="rounded-full border border-accent px-2.5 py-0.5 text-[11px] font-semibold text-accent">
                {p.label ?? `Round ${p.round}`}
                {p.via && <span className="font-normal text-ink-tertiary"> via {p.via}</span>}
              </span>
            ))}
            {!plan.hasFirst && (
              <span className="rounded-full border border-border-strong px-2.5 py-0.5 text-[11px] font-semibold text-ink-tertiary line-through opacity-70">1st</span>
            )}
          </>
        )}
      </div>
      {plan.picks.length > 0 && <p className="mt-1.5 text-[11px] text-ink-tertiary">{SLOT_NOTE(plan)}</p>}
      {plan.picks.length > 0 && plan.noPicksIn.length > 0 && (
        <p className="mt-1 text-[11px] text-ink-tertiary">No {plan.noPicksIn.join(" or ")} picks, so this plans for your {plan.season} picks.</p>
      )}
    </div>
  );
}

function DraftTargets({ result, href }: { result: NeedsResult; href: (id: string) => string }) {
  const plan = result.draftPlan;
  const pos = plan?.position ?? result.recommendations[0]?.position;

  if (!plan) {
    const group = result.recommendations[0];
    if (!group) return null;
    return (
      <section className={CARD}>
        <p className={cn(EYEBROW, "text-accent")}>Top prospects at {group.position}</p>
        <div className="mt-3">
          {group.prospects.slice(0, 4).map((p, i) => (
            <PlayerRow key={p.id} player={fromRecommendation(p, result)} href={href(p.id)} rank={i + 1} />
          ))}
        </div>
        <SeeAll result={result} href={href} label="See all targets" />
      </section>
    );
  }

  const footnote = (
    <p className="mt-3 text-[11px] text-ink-tertiary">
      Based on {plan.sims} simulated {plan.rounds}-round drafts using the Mock Draft engine.
    </p>
  );

  if (plan.picks.length === 0) {
    return (
      <section className={CARD}>
        <p className={cn(EYEBROW, "text-accent")}>Your draft targets · {pos}</p>
        <PickPills plan={plan} />
        {plan.waivers.length > 0 && (
          <>
            <p className={cn(EYEBROW, "mt-5")}>Waiver targets</p>
            <p className="mt-1 text-xs text-ink-tertiary">
              {plan.waivers[0]?.freeAgent
                ? `${pos} prospects nobody took in your league’s rookie draft.`
                : `${pos} prospects likely to go undrafted in your ${plan.rounds}-round rookie draft. Grab them off waivers once it’s over.`}
            </p>
            <WaiverList waivers={plan.waivers} href={href} limit={4} />
          </>
        )}
        {plan.tradeTargets.length > 0 && (
          <>
            <p className={cn(EYEBROW, "mt-5")}>Trade targets</p>
            <p className="mt-1 text-xs text-ink-tertiary">The top {pos}s, and the pick you’d need to land each one.</p>
            <div className="mt-1">
              {plan.tradeTargets.map((t) => (
                <PlayerRow key={t.id} player={t} href={href(t.id)} chip={tradeChip(t)} />
              ))}
            </div>
          </>
        )}
        <Link
          href="/mock-draft"
          className="mt-4 flex items-center justify-center gap-1.5 rounded-[10px] bg-accent px-4 py-2.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-accent-dim"
        >
          Mock draft <ArrowRight className="h-4 w-4" />
        </Link>
        {footnote}
      </section>
    );
  }

  const [first, ...rest] = plan.picks;
  const firstLabel = first?.label ?? `Round ${first?.round}`;
  const hero = first?.bestBet ?? null;
  const heroColor = tierColor(hero?.tier);
  const heroBorder = hero?.tier ? getTierColor(hero.tier as Tier) : undefined;

  return (
    <section className={CARD}>
      <p className={cn(EYEBROW, "text-accent")}>Your draft targets · {pos}</p>
      <PickPills plan={plan} />

      <div className="mt-5 flex items-baseline justify-between">
        <span className={EYEBROW}>{hero ? `Best bet at ${firstLabel}` : `At ${firstLabel}`}</span>
        {first?.overall && <span className="text-[11px] text-ink-tertiary">pick {first.overall}</span>}
      </div>
      {hero ? (
        <Link href={href(hero.id)} prefetch={false} className="mt-3 block">
          <div className="flex items-center gap-3.5">
            <Avatar player={hero} size={64} borderColor={heroBorder} />
            <div className="min-w-0">
              <p className="font-headline text-[28px] uppercase leading-[0.95] text-ink">{hero.name}</p>
              <p className="mt-1.5 flex items-center gap-1 font-mono text-[11px] text-ink-tertiary">
                {hero.position}
                {hero.school && (
                  <>
                    {" · "}
                    <SchoolLogo url={hero.schoolLogoUrl} size={11} /> {hero.school}
                  </>
                )}
                {" · "}
                {plan.season}
              </p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <span className="font-headline text-[40px] leading-none" style={{ color: heroColor }}>
              {hero.score !== null ? hero.score.toFixed(1) : "—"}
            </span>
            {hero.tier && (
              <span className="rounded-full border-[1.5px] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.08em]" style={{ color: heroColor, borderColor: heroColor }}>
                {hero.tier}
              </span>
            )}
            {availabilityChip(hero.availablePct)}
          </div>
          <p className="mt-1 text-[11px] text-ink-tertiary">{hero.scoreKind === "PD" ? "Pre-Draft Score" : "DD Score"}</p>
          <p className="mt-2.5 text-[13px] leading-relaxed text-ink-secondary">{heroLine(firstLabel, hero.availablePct)}</p>
        </Link>
      ) : (
        <p className="mt-2 text-[13px] text-ink-secondary">No {pos} prospects are likely to be there at {firstLabel}.</p>
      )}

      {first && first.others.length > 0 && (
        <>
          <p className={cn(EYEBROW, "mt-4")}>Worth a look at {firstLabel}</p>
          <div className="mt-1">
            {first.others.map((t: PlanTarget) => (
              <PlayerRow key={t.id} player={t} href={href(t.id)} chip={availabilityChip(t.availablePct)} />
            ))}
          </div>
        </>
      )}

      {rest.map((pick, i) => {
        const label = pick.label ?? `Round ${pick.round}`;
        const rows = [pick.bestBet, ...pick.others].filter((x): x is PlanTarget => !!x).slice(0, 2);
        return (
          <div key={i}>
            <div className="mt-5 flex items-baseline justify-between">
              <span className={EYEBROW}>At {label}</span>
              {pick.overall && <span className="text-[11px] text-ink-tertiary">pick {pick.overall}</span>}
            </div>
            {rows.length > 0 ? (
              <div className="mt-1">
                {rows.map((t) => (
                  <PlayerRow key={t.id} player={t} href={href(t.id)} chip={availabilityChip(t.availablePct)} />
                ))}
              </div>
            ) : (
              <p className="mt-2 text-[13px] text-ink-secondary">No {pos} prospects are likely to be there.</p>
            )}
          </div>
        );
      })}

      {plan.outOfReach.length > 0 && (
        <div className="mt-4 rounded-xl bg-surface-raised p-3 text-xs leading-relaxed text-ink-secondary">
          <span className="font-semibold text-ink">{plan.hasFirst ? "Out of reach with your picks:" : "Out of reach without a 1st:"}</span>{" "}
          {joinList(plan.outOfReach.map((p) => p.name))} {plan.outOfReach.length > 1 ? "go" : "goes"} before {firstLabel} in nearly every simulated draft.
        </div>
      )}

      {plan.waivers.length > 0 && (
        <>
          <p className={cn(EYEBROW, "mt-5")}>Waiver targets</p>
          <p className="mt-1 text-xs text-ink-tertiary">
            {plan.waivers[0]?.freeAgent ? "Nobody took them in your league’s rookie draft." : "Likely undrafted. Worth a claim after the draft."}
          </p>
          <WaiverList waivers={plan.waivers} href={href} limit={3} />
        </>
      )}

      <SeeAll result={result} href={href} label={`See all ${pos} targets`} />
      {footnote}
    </section>
  );
}

function RosterBars({ result }: { result: NeedsResult }) {
  const rows = [
    ...[...result.needs]
      .sort((a, b) => b.percentile - a.percentile)
      .map((n) => ({
        key: n.position as string,
        label: n.position as string,
        percentile: n.percentile,
        meta: `${n.rosteredCount} player${n.rosteredCount === 1 ? "" : "s"} · ${kValue(n.totalValue)} value vs ${kValue(n.leagueAvgValue)} avg`,
      })),
    { key: "PICKS", label: "Picks", percentile: result.pickPercentile, meta: "2027–28 rookie picks · rounds 1–4" },
  ];
  return (
    <section className={CARD}>
      <div className="flex items-baseline justify-between">
        <p className={EYEBROW}>Roster vs. league</p>
        <span className="flex items-center gap-1.5 text-[11px] text-ink-tertiary">
          <span className="inline-block h-3 w-0.5 rounded bg-ink-tertiary/60" /> league avg
        </span>
      </div>
      <div className="mt-2">
        {rows.map((r, i) => {
          const tag = r.percentile >= 66 ? { t: "Strong", tone: "good" as Tone } : r.percentile < 34 ? { t: "Low", tone: "bad" as Tone } : { t: "Mid", tone: "neutral" as Tone };
          return (
            <div key={r.key} className={cn("py-3", i > 0 && "border-t border-border")}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: POSITION_COLOR[r.key] }} />
                  {r.label}
                  <span className={cn("rounded-full px-2 py-px text-[10px] font-bold uppercase tracking-[0.08em]", TONE[tag.tone])}>{tag.t}</span>
                </span>
                <span className="font-headline text-xl leading-none text-ink">
                  {ordinalSuffix(r.percentile)}
                  <span className="ml-1 font-body text-[11px] text-ink-tertiary">pctl</span>
                </span>
              </div>
              <div
                className="relative mt-2 h-2.5 rounded-full bg-surface-raised"
                role="img"
                aria-label={`${r.label}: ${ordinalSuffix(r.percentile)} percentile in your league`}
              >
                <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.max(3, r.percentile)}%`, backgroundColor: POSITION_COLOR[r.key] }} />
                <span className="absolute -bottom-1 -top-1 left-1/2 w-0.5 rounded bg-ink-tertiary/60" />
              </div>
              <p className="mt-1.5 font-mono text-[11px] text-ink-tertiary">{r.meta}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Movers({ result, href }: { result: NeedsResult; href: (id: string) => string }) {
  if (result.moversAtNeeds.length === 0) return null;
  return (
    <section className={CARD}>
      <p className={EYEBROW}>Movers at your needs</p>
      <p className="mt-1 text-[13px] text-ink-secondary">Prospects at your needs whose Pre-Draft Score moved recently.</p>
      <div className="mt-2">
        {result.moversAtNeeds.map((m) => {
          const up = m.delta > 0;
          return (
            <Link
              key={m.id}
              href={href(m.id)}
              prefetch={false}
              className="flex items-center gap-3 border-t border-border py-3 transition-colors duration-150 hover:bg-surface-raised/60 active:bg-surface-raised/60"
            >
              <Avatar player={m} size={40} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-headline text-base uppercase leading-none text-ink">{m.name}</p>
                <p className="mt-1 flex items-center gap-1 truncate font-mono text-[11px] text-ink-tertiary">
                  {m.position}
                  {m.school && (
                    <>
                      {" · "}
                      <SchoolLogo url={m.schoolLogoUrl} size={11} /> {m.school}
                    </>
                  )}
                </p>
              </div>
              <Chip tone={up ? "good" : "bad"}>
                <span aria-hidden="true">{up ? "▲" : "▼"}</span>
                <span className="sr-only">{up ? "Up" : "Down"}</span>&nbsp;{Math.abs(m.delta).toFixed(1)}
              </Chip>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

export function TeamSyncResults({ result, onReset }: { result: NeedsResult; onReset: () => void }) {
  const leagueFormat = mockLeagueFormat(result.format, result.teFormat);
  const href = (id: string) => playerHref(id, leagueFormat);
  const strongest = [...result.needs].sort((a, b) => b.percentile - a.percentile)[0];
  const lightest = [...result.needs].sort((a, b) => a.percentile - b.percentile)[0];

  const pickTone = result.pickPercentile < 34 ? "text-faller" : result.pickPercentile >= 66 ? "text-riser" : "text-ink-secondary";
  const lightTone = lightest && lightest.percentile < 50 ? "text-faller" : "text-[#8A6700]";

  return (
    <div>
      <button type="button" onClick={onReset} className="mb-5 flex items-center gap-1.5 text-xs text-ink-tertiary hover:text-ink">
        <ArrowLeft className="h-3.5 w-3.5" /> Sync a different league
      </button>

      <section className={CARD}>
        <div className="flex items-center justify-between gap-3">
          <span className={cn(EYEBROW, "min-w-0 truncate")}>{result.leagueName}</span>
          <span className="shrink-0 rounded-full border border-border-strong px-2.5 py-0.5 text-[11px] font-semibold text-ink-secondary">
            {result.format === "SUPERFLEX" ? "Superflex" : "1 QB"}
            {result.teFormat === "TEP" ? " · TEP" : ""}
          </span>
        </div>
        <h2 className="mt-2 font-headline text-[40px] uppercase leading-[0.95] text-ink sm:text-5xl">{result.teamName}</h2>

        <div className="mt-4 flex items-center gap-4">
          <GradeRing grade={result.overallGrade.grade} percentile={result.overallGrade.percentile} />
          <div className="min-w-0">
            <p className="flex items-center gap-1.5">
              <span className={EYEBROW}>Team grade</span>
              <ScoreInfo
                label="Team Grade"
                info="Your team's total dynasty value, including your QB, RB, WR, and TE groups plus your owned 2027 and 2028 draft picks. The grade is ranked against the other real teams in your league, so the 50th percentile lands in the C range."
                iconClassName="h-3.5 w-3.5 text-ink-tertiary"
              />
            </p>
            <p className="mt-1 text-[15px] font-semibold text-ink">
              {ordinalSuffix(result.overallGrade.percentile)} percentile in your league
            </p>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink-secondary">{buildSummary(result.needs, result.pickPercentile)}</p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 overflow-hidden rounded-xl border border-border">
          <div className="p-3">
            <p className="text-[11px] text-riser">Strength</p>
            <p className="mt-1.5 font-headline text-[28px] leading-none text-ink">{strongest?.position ?? "—"}</p>
            {strongest && <p className="mt-1 text-[11px] text-ink-tertiary">{ordinalSuffix(strongest.percentile)} pctl</p>}
          </div>
          <div className="border-l border-border p-3">
            <p className={cn("text-[11px]", lightTone)}>Lightest spot</p>
            <p className="mt-1.5 font-headline text-[28px] leading-none text-ink">{lightest?.position ?? "—"}</p>
            {lightest && <p className="mt-1 text-[11px] text-ink-tertiary">{ordinalSuffix(lightest.percentile)} pctl</p>}
          </div>
          <div className="border-l border-border p-3">
            <p className={cn("text-[11px]", pickTone)}>Draft picks</p>
            <p className="mt-1.5 font-headline text-[28px] leading-none text-ink">{ordinalSuffix(result.pickPercentile)}</p>
            <p className="mt-1 text-[11px] text-ink-tertiary">pctl · rds 1–4</p>
          </div>
        </div>
      </section>

      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2 lg:items-start">
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
          <RosterBars result={result} />
          <div className="hidden lg:block">
            <Movers result={result} href={href} />
          </div>
        </div>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
          <DraftTargets result={result} href={href} />
          <div className="lg:hidden">
            <Movers result={result} href={href} />
          </div>
        </div>
      </div>

      <section className="mt-4 flex items-center gap-3 rounded-2xl border border-accent/25 bg-accent/5 p-4">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink">Mock Draft knows your team</p>
          <p className="mt-0.5 text-xs text-ink-secondary">Picks at your needs get a Suggested tab while you draft.</p>
        </div>
        <Link
          href="/mock-draft"
          className="flex shrink-0 items-center gap-1.5 rounded-[10px] bg-accent px-3.5 py-2.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-accent-dim"
        >
          Mock draft <ArrowRight className="h-4 w-4" />
        </Link>
      </section>
    </div>
  );
}
