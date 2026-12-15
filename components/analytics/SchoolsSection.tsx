"use client";

import Link from "next/link";
import { Fragment, useMemo, useState, type ReactNode } from "react";
import type { Position, Prospect } from "@/types/prospect";
import { useAnalyticsProspects } from "@/components/analytics/AnalyticsData";
import { useScoringMode } from "@/components/analytics/ScoringModeContext";
import { useLeagueFormat } from "@/components/analytics/LeagueFormatContext";
import { DashboardCard } from "@/components/analytics/DashboardCard";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, ChevronRight, Search } from "@/components/ui/SiteIcons";
import { ddScoreForFormat, formatQueryValue, leagueFormatFromSelection, type LeagueFormatSelection } from "@/lib/analytics";
import { playerHref } from "@/lib/playerLinks";
import { outcomeText } from "@/lib/outcomeLabels";
import { cn } from "@/lib/utils";
import {
  OUTCOME_KEYS,
  SCORE_THRESHOLDS,
  compareSchools,
  completeClasses,
  computeSchoolStats,
  type OutcomeKey,
  type SchoolRow,
  type ScoreThreshold,
} from "@/lib/schoolStats";

/**
 * Analytics → Schools: every school ranked by what its drafted players did in
 * the NFL. Counts, not averages. Standard mode ranks by hits, Weighted by hit
 * points; the page's format toggle drives every DD Score count. See
 * lib/schoolStats.ts for exactly who is counted where.
 */

const POSITIONS: (Position | "ALL")[] = ["ALL", "QB", "RB", "WR", "TE"];
const MIN_OPTIONS = [1, 3, 5, 10] as const;
const PAGE = 25;

const OUTCOME_META: Record<OutcomeKey, { label: string; color: string }> = {
  superstar: { label: "Superstar", color: "#14532D" },
  stud: { label: "Stud", color: "#15803D" },
  mys: { label: "Multi-Year Starter", color: "#22C55E" },
  "1ys": { label: "One-Year Starter", color: "#86EFAC" },
  rp: { label: "Role Player", color: "#9CA3AF" },
  bench: { label: "Bench", color: "#CBD5E1" },
  bust: { label: "Bust", color: "#E5A3A3" },
};

type SortKey = "rank" | "name" | "primary" | "rate" | "top" | "blueChip" | "drafted" | "vsGrades" | `t${ScoreThreshold}`;

const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);
const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}`;

function vsGrades(r: SchoolRow): number | null {
  return r.gradedCount > 0 ? r.gradedHits - r.expectedHits : null;
}

function sortValue(r: SchoolRow, key: SortKey, weighted: boolean): number | string | null {
  switch (key) {
    case "name": return r.name;
    case "primary": return weighted ? r.hitPoints : r.hits;
    case "rate": return weighted ? r.valueScore : r.hitRate;
    case "top": return r.outcomes.superstar * 1000 + r.outcomes.stud;
    case "blueChip": return r.thresholds[80];
    case "drafted": return r.drafted;
    case "vsGrades": return vsGrades(r);
    case "rank": return null;
    default: return r.thresholds[Number(key.slice(1)) as ScoreThreshold];
  }
}

export function SchoolsSection() {
  const prospects = useAnalyticsProspects();
  const { mode } = useScoringMode();
  const weighted = mode === "weighted";
  const { selection } = useLeagueFormat();
  const leagueFormat = leagueFormatFromSelection(selection);

  const classYears = useMemo(
    () => [...new Set(prospects.filter((p) => p.hasDraftData === true && p.draftClass).map((p) => p.draftClass as string))].sort(),
    [prospects]
  );
  const complete = useMemo(() => completeClasses(prospects), [prospects]);

  const [position, setPosition] = useState<Position | "ALL">("ALL");
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const fromClass = from ?? classYears[0] ?? "2010";
  const toClass = to ?? classYears[classYears.length - 1] ?? "2026";
  const [minFinished, setMinFinished] = useState<number>(5);
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("rank");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showCounts, setShowCounts] = useState(false);
  const [showVsGrades, setShowVsGrades] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const filters = useMemo(() => ({ selection, position, fromClass, toClass }), [selection, position, fromClass, toClass]);
  const rows = useMemo(() => computeSchoolStats(prospects, filters, complete), [prospects, filters, complete]);

  const ranked = useMemo(() => {
    const q = query.trim().toLowerCase();
    const visible = rows.filter((r) => r.finished >= minFinished && (!q || r.name.toLowerCase().includes(q) || r.code.toLowerCase().includes(q)));
    const byRank = [...visible].sort((a, b) => compareSchools(a, b, weighted));
    if (sortKey === "rank") return sortDir === "desc" ? byRank : byRank.reverse();
    const dir = sortDir === "asc" ? 1 : -1;
    return byRank.sort((a, b) => {
      const av = sortValue(a, sortKey, weighted);
      const bv = sortValue(b, sortKey, weighted);
      if (av === null && bv === null) return 0;
      if (av === null) return 1; // no value sorts last either way
      if (bv === null) return -1;
      if (typeof av === "string" || typeof bv === "string") return String(av).localeCompare(String(bv)) * dir;
      return (av - bv) * dir;
    });
  }, [rows, minFinished, query, sortKey, sortDir, weighted]);

  const shown = showAll ? ranked : ranked.slice(0, PAGE);
  const completeInRange = classYears.filter((y) => complete.has(y) && Number(y) >= Number(fromClass) && Number(y) <= Number(toClass));
  const formatLabel = `${selection.qbFormat === "1QB" ? "1QB" : "Superflex"}${selection.tepFormat === "TEP" ? " TEP" : ""}`;
  const resultsSpan = completeInRange.length ? `${completeInRange[0]}–${completeInRange[completeInRange.length - 1]}` : "none in range";
  const posLabel = position === "ALL" ? "" : `${position} `;

  function setSort(key: SortKey) {
    if (key === sortKey) setSortDir(sortDir === "asc" ? "desc" : "asc");
    else { setSortKey(key); setSortDir(key === "name" ? "asc" : "desc"); }
  }
  const sortTh = (key: SortKey, label: ReactNode, right = true) => (
    <SortTh key={key} label={label} active={sortKey === key} dir={sortDir} onClick={() => setSort(key)} className={right ? "text-right" : "text-left"} />
  );
  const primaryLabel = weighted ? "Hit points" : "Hits";
  const rateLabel = weighted ? "Value Score" : "Hit rate";
  const playersLink = (r: SchoolRow) => `/players?school=${encodeURIComponent(r.code)}&format=${formatQueryValue(selection)}`;

  const controls = (
    <div className="flex flex-wrap items-center gap-2">
      <Segmented options={POSITIONS.map((p) => ({ value: p, label: p === "ALL" ? "All" : p }))} value={position} onChange={(v) => setPosition(v as Position | "ALL")} label="Position" />
      <div className="flex items-center gap-1.5">
        <SelectBox label="First class" value={fromClass} onChange={(v) => { setFrom(v); if (Number(v) > Number(toClass)) setTo(v); }} options={classYears.map((y) => ({ value: y, label: y }))} />
        <span className="text-ink-tertiary">–</span>
        <SelectBox label="Last class" value={toClass} onChange={(v) => { setTo(v); if (Number(v) < Number(fromClass)) setFrom(v); }} options={classYears.map((y) => ({ value: y, label: y }))} />
      </div>
      <SelectBox label="Minimum finished careers" value={String(minFinished)} onChange={(v) => setMinFinished(Number(v))} options={MIN_OPTIONS.map((m) => ({ value: String(m), label: m === 1 ? "Any sample" : `Min. ${m} finished` }))} />
      <label className="relative flex h-10 w-full items-center sm:w-48">
        <span className="sr-only">Search schools</span>
        <Search className="pointer-events-none absolute left-3 h-4 w-4 text-ink-tertiary" />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search schools" className="h-10 w-full rounded-lg border border-border-strong bg-surface pl-9 pr-3 text-base text-ink placeholder:text-ink-tertiary focus:border-accent focus:outline-none sm:text-[13px]" />
      </label>
    </div>
  );

  return (
    <div className="space-y-5">
      <DashboardCard title="Schools, ranked" description="Tap a school to see its outcomes, score counts and best players.">
        {controls}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="font-mono text-[11px] uppercase tracking-wide text-ink-tertiary">
            {primaryLabel} &amp; outcomes: final {posLabel}careers, {resultsSpan} classes · Score counts: drafted {posLabel}players {fromClass}–{toClass}, {formatLabel}
          </p>
          <div className="hidden items-center gap-2 sm:flex">
            <ToggleChip on={showCounts} onClick={() => setShowCounts(!showCounts)}>Score counts</ToggleChip>
            <ToggleChip on={showVsGrades} onClick={() => setShowVsGrades(!showVsGrades)}>vs. grades</ToggleChip>
          </div>
        </div>

        {ranked.length === 0 ? (
          <p className="mt-6 border border-border px-4 py-8 text-center text-sm text-ink-secondary">No schools match these filters. Try a lower minimum or a wider class range.</p>
        ) : (
          <>
            {/* Desktop */}
            <div className="mt-4 hidden overflow-x-auto border border-border sm:block">
              <table className="w-full min-w-[760px] border-collapse text-sm">
                <thead>
                  <tr className="bg-surface-raised">
                    {sortTh("rank", "#", false)}
                    {sortTh("name", "School", false)}
                    {sortTh("primary", primaryLabel)}
                    {sortTh("rate", rateLabel)}
                    {!showCounts && sortTh("top", "Superstar · Stud")}
                    {!showCounts && sortTh("blueChip", "Blue Chip+")}
                    {showCounts && SCORE_THRESHOLDS.map((t) => sortTh(`t${t}`, `${t}+`))}
                    {sortTh("drafted", "Drafted")}
                    {showVsGrades && sortTh("vsGrades", "vs. grades")}
                    {!showCounts && (
                      <th scope="col" className="border-b-2 border-border-strong px-4 py-3 text-left font-mono text-[11px] font-medium uppercase tracking-widest2 text-ink-tertiary">Top NFL finisher</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r, i) => {
                    const open = expanded === r.code;
                    const top = r.bestHits[0];
                    const cols = 5 + (showCounts ? SCORE_THRESHOLDS.length : 3) + (showVsGrades ? 1 : 0);
                    return (
                      <Fragment key={r.code}>
                        <tr
                          className={cn("cursor-pointer border-t border-border transition-colors duration-150 hover:bg-surface-raised", open && "bg-surface-raised")}
                          onClick={() => setExpanded(open ? null : r.code)}
                        >
                          <td className="whitespace-nowrap px-4 py-3 font-data text-ink-tertiary">
                            <button type="button" aria-expanded={open} aria-label={`${open ? "Hide" : "Show"} ${r.name} details`} onClick={(e) => { e.stopPropagation(); setExpanded(open ? null : r.code); }} className="mr-1 inline-flex align-[-2px] text-ink-tertiary hover:text-ink">
                              {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                            </button>
                            {i + 1}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 font-medium text-ink">{r.name}</td>
                          <td className="px-4 py-3 text-right font-data font-semibold text-ink">{weighted ? r.hitPoints.toLocaleString("en-US") : r.hits}</td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-data text-ink-secondary">
                            <RateCell r={r} weighted={weighted} />
                          </td>
                          {!showCounts && <td className="px-4 py-3 text-right font-data text-ink-secondary">{r.outcomes.superstar} · {r.outcomes.stud}</td>}
                          {!showCounts && <td className="px-4 py-3 text-right font-data text-ink-secondary">{r.thresholds[80]}</td>}
                          {showCounts && SCORE_THRESHOLDS.map((t) => <td key={t} className="px-4 py-3 text-right font-data text-ink-secondary">{r.thresholds[t]}</td>)}
                          <td className="px-4 py-3 text-right font-data text-ink-secondary">{r.drafted}</td>
                          {showVsGrades && <td className="whitespace-nowrap px-4 py-3 text-right font-data"><VsGradesCell r={r} /></td>}
                          {!showCounts && (
                            <td className="max-w-[200px] truncate px-4 py-3 text-ink-secondary">
                              {top ? (
                                <Link href={playerHref(top.id, leagueFormat)} prefetch={false} onClick={(e) => e.stopPropagation()} className="hover:text-accent hover:underline">
                                  {top.name} <span className="font-mono text-[11px] text-ink-tertiary">{outcomeText(top.finish) ?? top.finish}</span>
                                </Link>
                              ) : "—"}
                            </td>
                          )}
                        </tr>
                        {open && (
                          <tr className="bg-surface-raised">
                            <td colSpan={cols} className="px-6 pb-6 pt-2">
                              <SchoolDetail r={r} selection={selection} weighted={weighted} resultsSpan={resultsSpan} playersHref={playersLink(r)} />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile */}
            <div className="mt-4 sm:hidden">
              <SelectBox
                label="Sort schools by"
                wide
                value={`${sortKey}:${sortDir}`}
                onChange={(v) => { const [k, d] = v.split(":"); setSortKey(k as SortKey); setSortDir(d as "asc" | "desc"); }}
                options={[
                  { value: "rank:desc", label: `Sort: ${primaryLabel}` },
                  { value: "rate:desc", label: `Sort: ${rateLabel}` },
                  { value: "blueChip:desc", label: "Sort: Blue Chip+" },
                  { value: "top:desc", label: "Sort: Superstars" },
                  { value: "drafted:desc", label: "Sort: Drafted" },
                  { value: "vsGrades:desc", label: "Sort: vs. grades" },
                  { value: "name:asc", label: "Sort: Name" },
                ]}
              />
              <div className="mt-3 border border-border">
                {shown.map((r, i) => {
                  const open = expanded === r.code;
                  return (
                    <div key={r.code} className="border-t border-border first:border-t-0">
                      <button type="button" aria-expanded={open} onClick={() => setExpanded(open ? null : r.code)} className={cn("flex min-h-[44px] w-full items-center justify-between gap-3 px-4 py-3 text-left", open && "bg-surface-raised")}>
                        <div className="min-w-0">
                          <span className="font-medium text-ink"><span className="font-data text-ink-tertiary">{i + 1}</span>&nbsp; {r.name}</span>
                          <p className="mt-0.5 truncate text-xs text-ink-tertiary">
                            {weighted
                              ? `Value ${r.valueScore === null ? "—" : r.valueScore.toFixed(1)} · ${r.hits} hits · ${r.thresholds[80]} Blue Chip+`
                              : `${r.hitRate === null ? "—" : `${pct(r.hitRate)} of ${r.hits + r.misses}`} · ${r.thresholds[80]} Blue Chip+`}
                            {showVsGrades || sortKey === "vsGrades" ? ` · ${vsGrades(r) === null ? "—" : signed(vsGrades(r)!)} vs. grades` : ""}
                          </p>
                        </div>
                        <span className="shrink-0 text-right">
                          <span className="font-mono text-sm font-semibold text-ink">{weighted ? r.hitPoints.toLocaleString("en-US") : r.hits}</span>
                          <span className="block font-mono text-[10px] uppercase text-ink-tertiary">{weighted ? "pts" : "hits"}</span>
                        </span>
                      </button>
                      {open && (
                        <div className="border-t border-border bg-surface-raised px-4 pb-5 pt-3">
                          <SchoolDetail r={r} selection={selection} weighted={weighted} resultsSpan={resultsSpan} playersHref={playersLink(r)} compact />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {ranked.length > PAGE && (
              <div className="mt-4 flex items-center justify-between gap-3">
                <p className="font-mono text-xs text-ink-tertiary">Showing {shown.length} of {ranked.length} schools</p>
                <button type="button" onClick={() => setShowAll(!showAll)} className="min-h-[44px] text-sm font-semibold text-accent hover:underline">
                  {showAll ? "Show top 25" : `Show all ${ranked.length}`}
                </button>
              </div>
            )}
          </>
        )}
      </DashboardCard>

      <div className="grid gap-5 lg:grid-cols-2">
        <DashboardCard
          title="Talent sent vs. results"
          description={`Each dot is a school shown in the table above. Schools higher than their neighbors turned more Blue Chip+ talent into ${weighted ? "hit points" : "hits"}.`}
        >
          <div className="hidden sm:block"><TalentScatter rows={ranked} weighted={weighted} /></div>
          <div className="sm:hidden"><TalentScatter rows={ranked} weighted={weighted} compact /></div>
        </DashboardCard>
        <DashboardCard title="Best by position" description={`Most ${weighted ? "hit points" : "hits"} at each position, final careers from ${resultsSpan} classes.`}>
          <BestByPosition prospects={prospects} selection={selection} fromClass={fromClass} toClass={toClass} complete={complete} weighted={weighted} />
        </DashboardCard>
      </div>
    </div>
  );
}

function RateCell({ r, weighted }: { r: SchoolRow; weighted: boolean }) {
  if (weighted) {
    return r.valueScore === null ? <>—</> : <>{r.valueScore.toFixed(1)} <span className="text-ink-tertiary">of {r.valueCount}</span></>;
  }
  const graded = r.hits + r.misses;
  return r.hitRate === null ? <>—</> : <>{pct(r.hitRate)} <span className="text-ink-tertiary">of {graded}</span></>;
}

function VsGradesCell({ r }: { r: SchoolRow }) {
  const v = vsGrades(r);
  if (v === null) return <span className="text-ink-tertiary">—</span>;
  return (
    <span title={`${r.gradedHits} hits vs. ${r.expectedHits.toFixed(1)} suggested by their DD Scores`} className={cn("font-semibold", v >= 0.05 ? "text-riser" : v <= -0.05 ? "text-faller" : "text-ink-secondary")}>
      {signed(v)} <span className="font-normal text-ink-tertiary">({r.gradedHits} vs. {r.expectedHits.toFixed(1)})</span>
    </span>
  );
}

function SchoolDetail({ r, selection, weighted, resultsSpan, playersHref, compact = false }: { r: SchoolRow; selection: LeagueFormatSelection; weighted: boolean; resultsSpan: string; playersHref: string; compact?: boolean }) {
  const leagueFormat = leagueFormatFromSelection(selection);
  const total = OUTCOME_KEYS.reduce((a, k) => a + r.outcomes[k], 0);
  const lab = "font-mono text-[11px] uppercase tracking-wide text-ink-tertiary";
  const v = vsGrades(r);
  return (
    <div>
      <div className={cn("grid gap-6", compact ? "grid-cols-1" : "lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_minmax(0,1fr)]")}>
        <div>
          <div className={lab}>Final careers · {total} {total === 1 ? "player" : "players"}, {resultsSpan}</div>
          {total > 0 ? (
            <>
              <div className="mt-2 flex h-3 overflow-hidden rounded" role="img" aria-label={OUTCOME_KEYS.filter((k) => r.outcomes[k]).map((k) => `${OUTCOME_META[k].label} ${r.outcomes[k]}`).join(", ")}>
                {OUTCOME_KEYS.filter((k) => r.outcomes[k]).map((k) => (
                  <i key={k} className="block h-full" style={{ width: `${(100 * r.outcomes[k]) / total}%`, background: OUTCOME_META[k].color }} />
                ))}
              </div>
              <div className="mt-2 flex flex-wrap gap-x-3.5 gap-y-1">
                {OUTCOME_KEYS.filter((k) => r.outcomes[k]).map((k) => (
                  <span key={k} className="inline-flex items-center gap-1.5 text-xs text-ink-secondary">
                    <span className="h-2 w-2 rounded-sm" style={{ background: OUTCOME_META[k].color }} />
                    {OUTCOME_META[k].label} <b className="text-ink">{r.outcomes[k]}</b>
                  </span>
                ))}
              </div>
              <p className="mt-2 text-xs text-ink-tertiary">
                {weighted ? `${r.hitPoints.toLocaleString("en-US")} hit points` : `${r.hits} ${r.hits === 1 ? "hit" : "hits"}`}
                {r.outcomes.rp ? " · Role Players count as neither hit nor miss" : ""}
                {v !== null ? ` · ${r.gradedHits} hits vs. ${r.expectedHits.toFixed(1)} suggested by their DD Scores` : ""}
              </p>
            </>
          ) : (
            <p className="mt-2 text-sm text-ink-secondary">No final careers yet in this range.</p>
          )}
          <div className={cn(lab, "mt-5")}>Drafted players by DD Score · {selection.qbFormat === "1QB" ? "1QB" : "Superflex"}{selection.tepFormat === "TEP" ? " TEP" : ""}, and up</div>
          <div className={cn("mt-2 grid gap-1.5", compact ? "grid-cols-3" : "grid-cols-6")}>
            {SCORE_THRESHOLDS.map((t) => (
              <div key={t} className="rounded-lg border border-border bg-surface px-2 py-2 text-center">
                <div className="font-data text-lg font-semibold text-ink">{r.thresholds[t]}</div>
                <div className="font-mono text-[10.5px] uppercase tracking-wide text-ink-tertiary">{t}+</div>
              </div>
            ))}
          </div>
        </div>
        <PlayerList title="Best NFL outcomes" empty="No hits yet in this range." players={r.bestHits.slice(0, 4)} format={leagueFormat} right={(p) => <><span className="font-mono text-[11px] text-ink-tertiary">{p.position} · {p.draftClass}</span> · {outcomeText(p.finish) ?? p.finish}</>} />
        <PlayerList title="Highest graded" empty="No drafted players in this range." players={r.highestGraded.slice(0, 4)} format={leagueFormat} right={(p) => <><b className="font-data text-ink">{ddScoreForFormat(p, selection)?.toFixed(1) ?? "—"}</b>{p.finish && !compact ? <> · {outcomeText(p.finish) ?? p.finish}</> : null}</>} />
      </div>
      <Link href={playersHref} prefetch={false} className="mt-5 inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-accent hover:underline">
        All {r.allProspects} {r.name} prospects in Players →
      </Link>
    </div>
  );
}

function PlayerList({ title, empty, players, format, right }: { title: string; empty: string; players: Prospect[]; format: ReturnType<typeof leagueFormatFromSelection>; right: (p: Prospect) => ReactNode }) {
  return (
    <div>
      <div className="font-mono text-[11px] uppercase tracking-wide text-ink-tertiary">{title}</div>
      {players.length === 0 ? (
        <p className="mt-2 text-sm text-ink-secondary">{empty}</p>
      ) : (
        <ul className="mt-1 text-sm">
          {players.map((p) => (
            <li key={p.id} className="flex items-baseline justify-between gap-3 border-t border-border py-2 first:border-t-0">
              <Link href={playerHref(p.id, format)} prefetch={false} className="min-w-0 truncate font-medium text-ink hover:text-accent hover:underline">{p.name}</Link>
              <span className="shrink-0 text-ink-secondary">{right(p)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function BestByPosition({ prospects, selection, fromClass, toClass, complete, weighted }: { prospects: Prospect[]; selection: LeagueFormatSelection; fromClass: string; toClass: string; complete: Set<string>; weighted: boolean }) {
  const lists = useMemo(
    () => (["QB", "RB", "WR", "TE"] as Position[]).map((position) => ({
      position,
      rows: computeSchoolStats(prospects, { selection, position, fromClass, toClass }, complete)
        .filter((r) => (weighted ? r.hitPoints : r.hits) > 0)
        .sort((a, b) => compareSchools(a, b, weighted))
        .slice(0, 5),
    })),
    [prospects, selection, fromClass, toClass, complete, weighted]
  );
  return (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
      {lists.map(({ position, rows }) => (
        <div key={position}>
          <div className="font-mono text-[11px] font-semibold uppercase tracking-wide text-accent">{position} {weighted ? "hit points" : "hits"}</div>
          {rows.length === 0 ? (
            <p className="mt-2 text-sm text-ink-secondary">No hits in this range.</p>
          ) : (
            <ol className="mt-1 text-sm">
              {rows.map((r, i) => (
                <li key={r.code} className="flex justify-between gap-3 border-t border-border py-2 first:border-t-0">
                  <span className="truncate text-ink">{i + 1}. {r.name}</span>
                  <span className="shrink-0 font-data text-ink-secondary">
                    {weighted ? <b className="text-ink">{r.hitPoints.toLocaleString("en-US")}</b> : <><b className="text-ink">{r.hits}</b> of {r.hits + r.misses}</>}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      ))}
    </div>
  );
}


function niceMax(v: number): number {
  if (v <= 4) return 4;
  const step = v <= 20 ? 4 : v <= 100 ? 20 : v <= 500 ? 100 : v <= 2000 ? 250 : 500;
  return Math.ceil(v / step) * step;
}

function TalentScatter({ rows, weighted, compact = false }: { rows: SchoolRow[]; weighted: boolean; compact?: boolean }) {
  // Phones get a narrower canvas so text stays readable at ~350px wide.
  const W = compact ? 360 : 640, H = compact ? 300 : 340, L = 40, R = 12, T = 14, B = 44;
  const fs = compact ? 12.5 : 11.5;
  const points = rows.map((r) => ({ r, x: r.thresholds[80], y: weighted ? r.hitPoints : r.hits }));
  if (points.length === 0) return <p className="text-sm text-ink-secondary">No schools to plot with these filters.</p>;
  const xMax = Math.max(3, Math.ceil(Math.max(...points.map((p) => p.x)) / 3) * 3);
  const yMax = niceMax(Math.max(...points.map((p) => p.y)));
  const xs = (v: number) => L + (v / xMax) * (W - L - R);
  const ys = (v: number) => H - B - (v / yMax) * (H - B - T);
  const xTicks = Array.from({ length: xMax / 3 + 1 }, (_, i) => i * 3);
  const yStep = yMax / 4;
  const yTicks = [0, 1, 2, 3, 4].map((i) => i * yStep);

  // Label the leaders, skipping any label that would overlap one already placed.
  const placed: [number, number, number, number][] = [];
  const labels: { x: number; y: number; anchor: "start" | "end"; text: string }[] = [];
  const leaders = [...points].sort((a, b) => b.y - a.y || b.x - a.x).slice(0, compact ? 6 : 10);
  for (const p of leaders) {
    const cx = xs(p.x), cy = ys(p.y), w = p.r.name.length * fs * 0.58 + 4;
    for (const [dx, dy, anchor] of [[9, 4, "start"], [-9, 4, "end"], [9, -9, "start"], [-9, -9, "end"], [9, 16, "start"]] as const) {
      const x0 = anchor === "end" ? cx + dx - w : cx + dx;
      const box: [number, number, number, number] = [x0, cy + dy - 11, x0 + w, cy + dy + 2];
      if (box[0] < L || box[2] > W - 2 || box[1] < 0) continue;
      if (placed.every((b) => box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3])) {
        placed.push(box);
        labels.push({ x: cx + dx, y: cy + dy, anchor, text: p.r.name });
        break;
      }
    }
  }
  const counts = new Map<string, number>();
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Blue Chip+ prospects against ${weighted ? "hit points" : "hits"} for ${points.length} schools`}>
      {xTicks.map((t) => (
        <g key={`x${t}`}>
          <line x1={xs(t)} x2={xs(t)} y1={T} y2={H - B} stroke="var(--color-border)" />
          <text x={xs(t)} y={H - B + 16} fontSize="11" textAnchor="middle" fill="var(--color-ink-tertiary)" className="font-mono">{t}</text>
        </g>
      ))}
      {yTicks.map((t) => (
        <g key={`y${t}`}>
          <line x1={L} x2={W - R} y1={ys(t)} y2={ys(t)} stroke="var(--color-border)" />
          <text x={L - 8} y={ys(t) + 4} fontSize="11" textAnchor="end" fill="var(--color-ink-tertiary)" className="font-mono">{Math.round(t).toLocaleString("en-US")}</text>
        </g>
      ))}
      {points.map((p) => {
        const key = `${p.x}:${p.y}`;
        const n = counts.get(key) ?? 0;
        counts.set(key, n + 1);
        const dx = n === 0 ? 0 : (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 4;
        return (
          <circle key={p.r.code} cx={xs(p.x) + dx} cy={ys(p.y)} r={3.5 + Math.sqrt(p.r.finished) * 0.6} fill="var(--color-accent)" fillOpacity={0.3} stroke="var(--color-accent)">
            <title>{`${p.r.name}: ${p.x} Blue Chip+, ${weighted ? `${p.y.toLocaleString("en-US")} hit points` : `${p.y} hits`}`}</title>
          </circle>
        );
      })}
      {labels.map((l) => (
        <text key={l.text} x={l.x} y={l.y} fontSize={fs} fontWeight={600} textAnchor={l.anchor} fill="var(--color-ink)">{l.text}</text>
      ))}
      <text x={(W + L) / 2} y={H - 8} fontSize="12" textAnchor="middle" fill="var(--color-ink-secondary)">Blue Chip+ prospects (DD Score 80+)</text>
      <text transform={`translate(12 ${(H - B + T) / 2}) rotate(-90)`} fontSize="12" textAnchor="middle" fill="var(--color-ink-secondary)">{weighted ? "Hit points" : "Hits"}</text>
    </svg>
  );
}

function SortTh({ label, active, dir, onClick, className }: { label: ReactNode; active: boolean; dir: "asc" | "desc"; onClick: () => void; className?: string }) {
  return (
    <th scope="col" aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"} className={cn("border-b-2 border-border-strong px-4 py-3", className)}>
      <button
        type="button"
        onClick={onClick}
        className={cn(
          "-m-1.5 flex items-center gap-1.5 p-1.5 font-mono text-[11px] font-medium uppercase tracking-widest2 transition-colors duration-150 xl:whitespace-nowrap",
          className?.includes("text-right") && "ml-auto",
          active ? "text-accent" : "text-ink-tertiary hover:text-ink"
        )}
      >
        {label}
        {active ? (dir === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />) : <ArrowUpDown className="h-3 w-3 opacity-40" />}
      </button>
    </th>
  );
}

function Segmented({ options, value, onChange, label }: { options: { value: string; label: string }[]; value: string; onChange: (v: string) => void; label: string }) {
  return (
    <div className="inline-flex h-10 shrink-0 rounded-lg border border-border-strong bg-surface p-0.5" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            "h-full whitespace-nowrap rounded-lg px-2.5 text-[13px] font-semibold transition-colors duration-150 sm:px-3",
            o.value === value ? "bg-accent text-white" : "text-ink-secondary hover:text-ink"
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function SelectBox({ label, value, onChange, options, wide = false }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; wide?: boolean }) {
  return (
    <label className={cn("relative inline-flex", wide && "w-full")}>
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn("h-10 appearance-none rounded-lg border border-border-strong bg-surface pl-3 pr-8 text-base font-semibold text-ink focus:border-accent focus:outline-none sm:text-[13px]", wide && "w-full")}
      >
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-tertiary" />
    </label>
  );
}

function ToggleChip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 items-center rounded-full border px-3 text-xs font-semibold transition-colors duration-150",
        on ? "border-accent bg-accent/10 text-accent" : "border-border-strong text-ink-secondary hover:text-ink"
      )}
    >
      {children}
    </button>
  );
}

