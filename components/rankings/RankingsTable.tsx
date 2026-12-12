"use client";

import type { ReactNode } from "react";

import { outcomeText } from "@/lib/outcomeLabels";
import { scopedRanks } from "@/lib/rankingScope";
import { FORMAT_QUERY_PARAM } from "@/lib/playerLinks";
import { Suspense, Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { markProgrammaticScroll } from "@/lib/programmaticScroll";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import {
  Search,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  X,
  Inbox,
} from "@/components/ui/SiteIcons";
import { replaceUrl } from "@/lib/replaceUrl";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/Badge";
import { TierBadge } from "@/components/rankings/TierBadge";
import { SchoolLogo } from "@/components/ui/SchoolLogo";
import { FilterSelect } from "@/components/rankings/FilterSelect";
import { Pagination } from "@/components/rankings/Pagination";
import { ALL_POSITIONS, ALL_TIERS } from "@/lib/prospects";
import { getTierColor, getTierTextColor } from "@/lib/tiers";
import { buildRanksWithinCollection, getRankForFormat, type LeagueFormat } from "@/lib/ddScore";
import { playerHref } from "@/lib/playerLinks";
import { PhotoPrefetchTrigger } from "@/components/rankings/PhotoPrefetchTrigger";
import { usePullToRefresh } from "@/lib/usePullToRefresh";
import { ScoreBar } from "@/components/ui/ScoreBar";
import { PullToRefreshIndicator } from "@/components/ui/PullToRefreshIndicator";
import { wasRecentBackNavigation, getSavedFormatForPath, saveFormatForPath } from "@/lib/formatPersistence";
import { getGlobalFormat, reportFormatUsed, parseFormatParam } from "@/lib/globalFormat";
import { WatchlistButton } from "@/components/watchlist/WatchlistButton";
import { ScoreTypeSelect } from "@/components/rankings/ScoreTypeSelect";
import { DialogSurface } from "@/components/ui/DialogSurface";
import { STAGE_SHORT_LABELS, autoStageFor, describeScoreType, scoreForType, type ScoreType } from "@/lib/scoreType";
import type { Position, Tier, Prospect } from "@/types/prospect";
import { isGenerationalScore } from "@/lib/scoreDisplay";
import { computeMarketGaps, marketKeyForFormat, type MarketEntry } from "@/lib/marketGap";
import { DEFAULT_DIR, PAGE_SIZE, VALID_SORT_KEYS, displayedRawScore, displayedScore, displayedTier, filterRankings, parseRankingsUrlState, rankingsStateKey, sortRankings, type RankingsPreview, type SortKey } from "@/lib/rankingsQuery";

function MarketGapTag({ gap }: { gap: number }) {
  if (gap === 0) return <span className="ml-2 text-[11px] text-ink-tertiary">Mkt even</span>;
  const up = gap > 0;
  return (
    <span className="ml-2 whitespace-nowrap font-data text-[11px] font-semibold" style={{ color: up ? "var(--color-riser)" : "var(--color-faller)" }} title={up ? `DD ranks this player ${gap} spot${gap === 1 ? "" : "s"} above FantasyCalc` : `DD ranks this player ${-gap} spot${gap === -1 ? "" : "s"} below FantasyCalc`}>
      Mkt {up ? "+" : "−"}{Math.abs(gap)}
    </span>
  );
}

export function RankingsTable({
  prospects,
  showBigBoardDividers,
  rankScope,
  onFormatChange,
  showClassColumn,
  earlyWatchMode,
  groupPreDraft,
  preview,
  onRefresh,
}: {
  prospects: Prospect[];
  /** Adds visible divider lines between tiers and every 12 picks
   *  (draft rounds) — only makes sense when every row shown belongs
   *  to a single class, so round numbering is meaningful. */
  showBigBoardDividers?: boolean;
  rankScope?: "global" | "collection";
  /** Fires with the table's own QB/TEP format on mount and on every
   *  change, so a parent page can drive other UI (e.g. a chart) off
   *  the exact same switches instead of duplicating them. */
  onFormatChange?: (format: LeagueFormat) => void;
  /** Adds a sortable Class column — only worth showing when the rows
   *  span more than one draft class (e.g. /players, /watchlist);
   *  redundant on a single class's own page. */
  showClassColumn?: boolean;
  /** Early watchlists intentionally omit unavailable score/tier outputs. */
  earlyWatchMode?: boolean;
  /** Labels where drafted (DD) players end and pre-draft classes begin,
   *  for lists that mix both (the watchlist). */
  groupPreDraft?: boolean;
  /** Players page only: the server-built first page, shown until the full
   *  list (`prospects`) has loaded. */
  preview?: RankingsPreview;
  /** Extra work for pull-to-refresh (the Players page reloads its list). */
  onRefresh?: () => Promise<void>;
}) {
  return (
    <Suspense fallback={null}>
      <RankingsTableInner
        prospects={prospects}
        showBigBoardDividers={showBigBoardDividers}
        rankScope={rankScope}
        onFormatChange={onFormatChange}
        showClassColumn={showClassColumn}
        earlyWatchMode={earlyWatchMode}
        groupPreDraft={groupPreDraft}
        preview={preview}
        onRefresh={onRefresh}
      />
    </Suspense>
  );
}

function RankingsTableInner({
  prospects,
  showBigBoardDividers,
  rankScope,
  onFormatChange,
  showClassColumn,
  earlyWatchMode,
  groupPreDraft,
  preview,
  onRefresh,
}: {
  prospects: Prospect[];
  showBigBoardDividers?: boolean;
  rankScope?: "global" | "collection";
  onFormatChange?: (format: LeagueFormat) => void;
  showClassColumn?: boolean;
  earlyWatchMode?: boolean;
  groupPreDraft?: boolean;
  /** Players page only: the server-built first page, shown until the full
   *  list (`prospects`) has loaded. */
  preview?: RankingsPreview;
  /** Extra work for pull-to-refresh (the Players page reloads its list). */
  onRefresh?: () => Promise<void>;
}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  // Covers both /players and /watchlist in one place — WatchlistContent
  // renders this exact component rather than its own list, so this
  // single integration point is the pull-to-refresh surface for both.
  const { pullDistance, refreshing, threshold } = usePullToRefresh({
    onRefresh: async () => {
      router.refresh();
      if (onRefresh) await onRefresh();
      // router.refresh() doesn't return a promise that resolves on
      // completion (a real Next.js App Router limitation, not a
      // choice here) — this floor just keeps the indicator visible
      // long enough to read as a real action rather than a flicker,
      // it isn't standing in for genuine completion detection.
      await new Promise((resolve) => setTimeout(resolve, 500));
    },
  });
  const urlFormat = searchParams.get("format");
  // Parsed with the same function the Players page uses on the server.
  const [initialUrlState] = useState(() => parseRankingsUrlState((key) => searchParams.get(key), earlyWatchMode));

  // An explicit ?format= URL param wins (a deliberate deep link); then a
  // genuine browser Back/Forward to this exact page restores what was
  // active here; otherwise the page-local default (lib/globalFormat).
  const [format, setFormatState] = useState<LeagueFormat>(() => {
    const explicit = parseFormatParam(urlFormat);
    if (explicit) return explicit;
    if (wasRecentBackNavigation()) {
      const restored = getSavedFormatForPath(pathname);
      if (restored) return restored;
    }
    // Server and first client render both use the default; the saved
    // preference is adopted right after mount (effect below).
    return "SUPERFLEX";
  });
  const userPickedFormat = useRef(false);
  const setFormat = useCallback((next: LeagueFormat) => {
    userPickedFormat.current = true;
    setFormatState(next);
    reportFormatUsed(next);
  }, []);
  useEffect(() => {
    if (parseFormatParam(urlFormat) || wasRecentBackNavigation()) return;
    const saved = getGlobalFormat();
    if (saved !== format) setFormatState(saved);
    // Mount-only: adopt the saved preference when nothing explicit is in the URL.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Early-watch classes have no published DD ranks yet. Their Rank column must
  // therefore be the real class rank of the exact Raw Score currently shown,
  // including the active 1QB/Superflex/TEP adjustment. Keep this map separate
  // from the normal collection-rank map so every early-watch use of a rank
  // (display, sorting, tie-breaking, round dividers, and pagination) resolves
  // to the same dynamic Raw Score ordering instead of falling back to a blank
  // static rank field or the row's current page position.
  const rawScoreRankMap = useMemo(() => {
    if (!earlyWatchMode) return null;
    const ranked = [...prospects].sort((a, b) => {
      const av = displayedRawScore(a, format) ?? -Infinity;
      const bv = displayedRawScore(b, format) ?? -Infinity;
      return bv - av || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
    });
    return new Map(ranked.map((p, i) => [p.id, i + 1]));
  }, [prospects, format, earlyWatchMode]);

  const collectionRankMap = useMemo(() => {
    if (rankScope !== "collection") return null;
    if (earlyWatchMode) return rawScoreRankMap;
    return buildRanksWithinCollection(prospects, format);
  }, [prospects, format, rankScope, earlyWatchMode, rawScoreRankMap]);
  // Report the table's own format up to the parent (e.g. so a chart above
  // this table can mirror the exact same QB/TEP switches) — fires on
  // mount and on every subsequent change, never the other way around.
  useEffect(() => {
    onFormatChange?.(format);
  }, [format, onFormatChange]);
  const [query, setQuery] = useState(initialUrlState.query);
  const [position, setPosition] = useState<Position | "all">(initialUrlState.position);
  const [tier, setTier] = useState<Tier | "all">(initialUrlState.tier);
  const [scoreType, setScoreType] = useState<ScoreType>(initialUrlState.scoreType);
  const [sortKey, setSortKey] = useState<SortKey>(initialUrlState.sortKey);
  const [sortDir, setSortDir] = useState<"asc" | "desc">(initialUrlState.sortDir);
  const rankingsListTopRef = useRef<HTMLDivElement | null>(null);

  const [page, setPageState] = useState(initialUrlState.page);

  // Keep this page's own format persisted per-path so a genuine browser
  // Back/Forward back to this exact page can restore it (see the
  // initializer above and lib/formatPersistence).
  useEffect(() => {
    saveFormatForPath(pathname, format);
  }, [pathname, format]);

  useEffect(() => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("format", FORMAT_QUERY_PARAM[format]);
    if (params.toString() !== searchParams.toString()) replaceUrl(`${pathname}?${params}`);
  }, [format, pathname, searchParams]);

  // Keeps the current page in the URL (via replace, not push, so it
  // doesn't spam browser history) — that way, clicking into a player
  // from page 3 and hitting back returns to page 3, not page 1.
  function setPage(newPage: number) {
    setPageState(newPage);
    // Pagination should reset the viewport to the top of the newly selected rankings list.
    requestAnimationFrame(() => {
      markProgrammaticScroll();
      rankingsListTopRef.current?.scrollIntoView({ behavior: "auto", block: "start" });
    });
    const params = new URLSearchParams(searchParams.toString());
    if (newPage <= 1) params.delete("page");
    else params.set("page", String(newPage));
    const qs = params.toString();
    replaceUrl(qs ? `${pathname}?${qs}` : pathname);
  }

  const schoolFilter = (searchParams.get("school") ?? "").trim();
  // Drop parameters this page can't apply (e.g. ?position=K, ?page=-1), so the
  // address bar and shared links never claim a filter that isn't in effect.
  useEffect(() => {
    const params = new URLSearchParams(searchParams.toString());
    const drop = (key: string, valid: (v: string) => boolean) => {
      const v = params.get(key);
      if (v !== null && !valid(v)) params.delete(key);
    };
    drop("position", (v) => ALL_POSITIONS.includes(v as Position));
    drop("tier", (v) => ALL_TIERS.includes(v as Tier));
    drop("page", (v) => /^[1-9]\d*$/.test(v));
    drop("sort", (v) => VALID_SORT_KEYS.includes(v as SortKey));
    drop("dir", (v) => v === "asc" || v === "desc");
    drop("stage", (v) => ["dd", "preDraft", "raw"].includes(v));
    drop("outcome", (v) => ["HIT", "RP", "MISS", "unresolved"].includes(v));
    if (params.toString() !== searchParams.toString()) replaceUrl(params.toString() ? `${pathname}?${params}` : pathname);
    // Mount-only clean-up of the incoming URL.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const stageFilter = searchParams.get("stage") ?? "all";
  const showOutcomes = searchParams.get("details") === "outcomes";
  const showMarket = searchParams.get("market") === "1";
  const [marketData, setMarketData] = useState<{ lists: Record<string, { players: Record<string, MarketEntry>; fetchedAt?: string }> } | null>(null);
  const [marketState, setMarketState] = useState<"idle" | "loading" | "ready" | "unavailable">("idle");
  useEffect(() => {
    if (!showMarket || marketState !== "idle") return;
    let cancelled = false;
    setMarketState("loading");
    fetch("/api/mock-draft/community")
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return;
        if (json?.source === "fantasycalc" && json.rankings) {
          setMarketData({ lists: json.rankings });
          setMarketState("ready");
        } else setMarketState("unavailable");
      })
      .catch(() => { if (!cancelled) setMarketState("unavailable"); });
    return () => { cancelled = true; };
  }, [showMarket, marketState]);
  const outcomeFilter = searchParams.get("outcome") ?? "all";
  // Phones get every sort/filter control in one bottom sheet (UX-01)
  // instead of a stack of selects above the list.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const advancedCount = Number(tier !== "all") + Number(stageFilter !== "all") + Number(outcomeFilter !== "all") + Number(showOutcomes) + Number(showMarket);
  const filtersActive = query.trim() !== "" || position !== "all" || advancedCount > 0 || schoolFilter !== "";
  const anyDrafted = useMemo(() => preview ? preview.anyDrafted : prospects.some((p) => p.hasDraftData === true), [preview, prospects]);
  const scopedRankMap = useMemo(
    () => preview ? new Map(Object.entries(preview.byFormat[format].ranks)) : scopedRanks(prospects, format),
    [preview, prospects, format]
  );
  // Same threshold ClassYearContent/[year]/page.tsx already use for
  // "early watch": a class is genuinely future/devy once it's more
  // than one year out — next year's imminent rookie class is not.
  // Used below to suppress the tier-colored left border specifically
  // for devy/future prospects on the combined rankings list, where
  // drafted, current, and future-class prospects all sit in one
  // list together (unlike a single class's own page). Reported
  // directly, with a photo.
  const currentYear = new Date().getFullYear();
  function isFutureProspect(p: Prospect) {
    return p.hasDraftData !== true && Number(p.draftClass) > currentYear + 1;
  }
  function setResearchFilter(key: string, value: string) { const params = new URLSearchParams(searchParams.toString()); if (value === "all") params.delete(key); else params.set(key, value); params.delete("page"); setPageState(1); replaceUrl(`${pathname}?${params}`); }
  const filtered = useMemo(
    () => filterRankings(prospects, { query, position, tier, format, earlyWatchMode, stageFilter, outcomeFilter, scoreType, schoolFilter }),
    [prospects, query, position, tier, format, earlyWatchMode, stageFilter, outcomeFilter, scoreType, schoolFilter]
  );

  const marketGaps = useMemo(() => {
    if (!showMarket || !marketData) return null;
    const list = marketData.lists[marketKeyForFormat(format)];
    if (!list) return null;
    return computeMarketGaps(prospects, list.players, (p) => displayedScore(p, format));
  }, [showMarket, marketData, prospects, format]);
  const marketAsOf = marketData?.lists[marketKeyForFormat(format)]?.fetchedAt;

  const sorted = useMemo(
    () => sortRankings(filtered, { sortKey, sortDir, format, collectionRankMap, rawScoreRankMap, earlyWatchMode, scoreType, marketGaps }),
    [filtered, sortKey, sortDir, format, collectionRankMap, rawScoreRankMap, earlyWatchMode, scoreType, marketGaps]
  );

  // Until the full list arrives the Players page draws the server-built page,
  // and only while the controls still ask for that exact view; a change made
  // before then shows a loading state instead of a stale answer.
  const previewView = preview ? preview.byFormat[format] : null;
  const previewMatches = !!preview && rankingsStateKey({ query, position, tier, scoreType, sortKey, sortDir, page, schoolFilter, stageFilter, outcomeFilter }) === preview.key;
  const listLoading = !!preview && !previewMatches;
  const previewRows = useMemo(() => new Map((preview?.rows ?? []).map((p) => [p.id, p])), [preview]);
  const totalCount = preview ? (previewMatches && previewView ? previewView.total : 0) : sorted.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const safePage = preview ? (previewView?.page ?? 1) : Math.min(page, totalPages);
  const pageItems = preview
    ? (previewMatches && previewView ? previewView.ids.map((id) => previewRows.get(id)).filter((p): p is Prospect => !!p) : [])
    : sorted.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  // One score column. The label comes from the full list (not the filtered
  // one) so it stays stable when a filter returns zero rows, and it always
  // names the score actually being shown. Lists that mix stages say so and
  // tag every row.
  const autoDescription = preview ? preview.autoDescription : describeScoreType(prospects, "auto", earlyWatchMode);
  // Explicit score types don't depend on the list; "auto" does.
  const scoreDescription = scoreType === "auto" ? autoDescription : describeScoreType(prospects, scoreType, earlyWatchMode);
  const scoreColumnLabel = scoreDescription.columnLabel;
  const autoSelectorStage = autoDescription.stagesShown.length === 1 ? autoDescription.stagesShown[0]! : null;
  const scoreSortKey: SortKey = scoreType === "auto" && earlyWatchMode ? "preDraftScore" : "score";
  const scoreValue = (p: Prospect): number | undefined =>
    scoreType === "auto" && earlyWatchMode ? displayedRawScore(p, format) : scoreForType(p, scoreType, format, earlyWatchMode);
  const scoreStageTag = (p: Prospect): string | null =>
    scoreType === "auto" && scoreDescription.mixed ? STAGE_SHORT_LABELS[autoStageFor(p, earlyWatchMode)] : null;
  // Explicit score types that a prospect doesn't have render as unavailable
  // rather than quietly showing some other score.
  const unavailableText = (p: Prospect): string => (scoreType !== "auto" && scoreValue(p) === undefined ? "N/A" : "—");
  // Round lines mark real draft-slot boundaries, so they only make sense when
  // the list is the plain class order. Any other score, sort, search or filter
  // reorders rows relative to their fixed ranks and would draw boundaries that
  // don't exist.
  const rankOrdered = (sortKey === "rank" || (earlyWatchMode && sortKey === "preDraftScore")) && sortDir === DEFAULT_DIR[sortKey];
  const dividersActive =
    !!showBigBoardDividers && rankOrdered && scoreType === "auto" && position === "all" && tier === "all" &&
    query.trim() === "" && stageFilter === "all" && outcomeFilter === "all";
  const showScores = true;
  // Pre-draft-only views hide the DD Score column, so a non-default score
  // type takes over the single score column instead.

  function replaceListingParams(update: (params: URLSearchParams) => void) {
    const params = new URLSearchParams(searchParams.toString());
    update(params);
    const qs = params.toString();
    replaceUrl(qs ? `${pathname}?${qs}` : pathname);
  }

  function resetPageParam(params: URLSearchParams) {
    params.delete("page");
  }

  // Picking a score type swaps the DD Score column for that score and
  // sorts the list by it; going back to DD Score restores the default order.
  function handleScoreTypeChange(next: ScoreType) {
    setScoreType(next);
    const nextKey: SortKey = next === "auto" ? (earlyWatchMode ? "preDraftScore" : "rank") : "score";
    const nextDir = DEFAULT_DIR[nextKey];
    setSortKey(nextKey);
    setSortDir(nextDir);
    setPageState(1);
    replaceListingParams((params) => {
      if (next === "auto") params.delete("scoreType");
      else params.set("scoreType", next);
      if (nextKey === "rank" || (earlyWatchMode && nextKey === "preDraftScore")) params.delete("sort");
      else params.set("sort", nextKey);
      params.delete("dir");
      resetPageParam(params);
    });
  }

  function handleSort(key: SortKey) {
    const nextDir = key === sortKey ? (sortDir === "asc" ? "desc" : "asc") : DEFAULT_DIR[key];
    setSortKey(key);
    setSortDir(nextDir);
    setPageState(1);
    replaceListingParams((params) => {
      if (key === "rank" && nextDir === "asc") params.delete("sort");
      else params.set("sort", key);
      if (nextDir === "asc") params.delete("dir");
      else params.set("dir", nextDir);
      resetPageParam(params);
    });
  }

  // Sheet "Sort by": picks a column with its default direction (no toggle).
  function handleSortSelect(key: SortKey) {
    const nextDir = DEFAULT_DIR[key];
    setSortKey(key);
    setSortDir(nextDir);
    setPageState(1);
    replaceListingParams((params) => {
      if (key === "rank" && nextDir === "asc") params.delete("sort");
      else params.set("sort", key);
      if (nextDir === "asc") params.delete("dir");
      else params.set("dir", nextDir);
      resetPageParam(params);
    });
  }

  function handleQueryChange(value: string) {
    setQuery(value);
    setPageState(1);
    replaceListingParams((params) => {
      if (value.trim()) params.set("q", value);
      else params.delete("q");
      resetPageParam(params);
    });
  }

  function handlePositionChange(value: Position | "all") {
    setPosition(value);
    setPageState(1);
    replaceListingParams((params) => {
      if (value === "all") params.delete("position");
      else params.set("position", value);
      resetPageParam(params);
    });
  }

  function handleTierChange(value: Tier | "all") {
    setTier(value);
    setPageState(1);
    replaceListingParams((params) => {
      if (value === "all") params.delete("tier");
      else params.set("tier", value);
      resetPageParam(params);
    });
  }

  function clearFilters() {
    setQuery("");
    setPosition("all");
    setTier("all");
    setPageState(1);
    replaceListingParams((params) => {
      params.delete("q");
      params.delete("school");
      params.delete("position");
      params.delete("tier");
      params.delete("stage");
      params.delete("outcome");
      params.delete("details");
      params.delete("market");
      resetPageParam(params);
    });
  }

  const rangeStart = totalCount === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  // Upcoming classes use one authoritative Pre-Draft Score column instead of
  // showing a second DD Score column full of TBD values. Drafted views retain
  // both score columns.
  const columnCount = showClassColumn ? 8 : 7;
  const rangeEnd = Math.min(safePage * PAGE_SIZE, totalCount);

  // Shared by both the QB and TEP toggles below — they were each
  // duplicating this exact set-state-then-sync-URL sequence, which
  // meant any future change to the format→query-param mapping had to
  // be made correctly in two places or the two toggles could silently
  // drift out of sync with each other.
  function applyFormat(nextFormat: LeagueFormat) {
    setFormat(nextFormat);
    const params = new URLSearchParams(searchParams.toString());
    if (nextFormat === "SUPERFLEX") params.delete("format");
    else if (nextFormat === "1QB") params.set("format", "1QB");
    else if (nextFormat === "1QB_TEP") params.set("format", "1QB_TEP");
    else params.set("format", "SUPERFLEX_TEP");
    params.delete("page");
    const qs = params.toString();
    replaceUrl(qs ? `${pathname}?${qs}` : pathname);
  }

  const positionSelect = (
    <FilterSelect
      label="Filter by position"
      value={position}
      onChange={(e) => handlePositionChange(e.target.value as Position | "all")}
    >
      <option value="all">All Positions</option>
      {ALL_POSITIONS.map((pos) => (
        <option key={pos} value={pos}>
          {pos}
        </option>
      ))}
    </FilterSelect>
  );

  // Rendered inline on tablet/desktop and inside the phone sheet.
  const advancedControls = (
    <>
          <FilterSelect
            label="Filter by tier"
            value={tier}
            onChange={(e) => handleTierChange(e.target.value as Tier | "all")}
          >
            <option value="all">All Tiers</option>
            {ALL_TIERS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </FilterSelect>

        <FilterSelect
          label="Which players"
          value={stageFilter}
          onChange={e => setResearchFilter("stage", e.target.value)}
        >
          {/* Filters which players are listed. The Score menu above picks
              which score is shown; the labels avoid the word "stage" here
              so the two don't read as the same control. */}
          <option value="all">All players</option>
          {anyDrafted && <option value="dd">Drafted players</option>}
          <option value="preDraft">Pre-draft prospects</option>
          <option value="raw">Raw-only prospects</option>
        </FilterSelect>
        {/* Outcome filters only mean something once someone in scope has been drafted. */}
        {anyDrafted && <FilterSelect
          label="Career outcome"
          value={outcomeFilter}
          onChange={e => setResearchFilter("outcome", e.target.value)}
        >
          <option value="all">All outcomes</option>
          <option value="HIT">Hit</option>
          <option value="RP">Push (Role Player)</option>
          <option value="MISS">Miss</option>
          <option value="unresolved">Unresolved</option>
        </FilterSelect>}
        {anyDrafted && <label className="flex items-center gap-2"><input type="checkbox" checked={showOutcomes} onChange={e => setResearchFilter("details", e.target.checked ? "outcomes" : "all")} />Show outcomes</label>}
        <label className="flex items-center gap-2"><input type="checkbox" checked={showMarket} onChange={e => setResearchFilter("market", e.target.checked ? "1" : "all")} />Compare to market</label>
        {showMarket && (
          <div className="flex flex-wrap items-center gap-2 text-ink-secondary">
            <button type="button" onClick={() => { setSortKey("marketGap"); setSortDir("desc"); setPageState(1); replaceListingParams((params) => { params.set("sort", "marketGap"); params.set("dir", "desc"); resetPageParam(params); }); }} className="border border-border px-2 py-1 hover:text-accent">DD higher than market</button>
            <button type="button" onClick={() => { setSortKey("marketGap"); setSortDir("asc"); setPageState(1); replaceListingParams((params) => { params.set("sort", "marketGap"); params.delete("dir"); resetPageParam(params); }); }} className="border border-border px-2 py-1 hover:text-accent">Market higher than DD</button>
            <span className="text-ink-tertiary">
              {marketState === "loading" ? "Loading market values…" : marketState === "unavailable" ? "Market values are unavailable right now." : marketGaps && marketGaps.size === 0 ? "Not enough FantasyCalc-valued prospects in this list to compare." : "Gap = FantasyCalc class rank minus DD class rank, among players both rank. FantasyCalc values come from completed fantasy trades; this is not rookie ADP or an expert ranking."}{marketAsOf ? ` Market as of ${new Date(marketAsOf).toLocaleDateString()}.` : ""}
            </span>
          </div>
        )}
        <p className="text-ink-tertiary">{rankScope === "collection" ? "Ranks within this class." : "DD ranks cover drafted prospects; incoming ranks are within their class and stage."} Historical grades use the current model, not archived draft-day ratings.</p>
    </>
  );

  const mobileSortOptions: [SortKey, string][] = [
    ["rank", "Rank"],
    ...(earlyWatchMode ? [["preDraftScore", "Score"] as [SortKey, string]] : [["score", "Score"] as [SortKey, string]]),
    ["tier", "Tier"],
    ["name", "Name"],
    ...(showClassColumn ? [["draftClass", "Class"] as [SortKey, string]] : []),
  ];
  const sortLabel = mobileSortOptions.find(([key]) => key === sortKey)?.[1] ?? (sortKey === "marketGap" ? "Market gap" : sortKey === "position" ? "Position" : sortKey === "school" ? "School" : "Rank");
  const mobileActiveCount = Number(position !== "all") + advancedCount + Number(scoreType !== "auto");
  const mobileSummary = [
    `Sorted by ${sortLabel} ${sortDir === "asc" ? "↑" : "↓"}`,
    position === "all" ? "All positions" : position,
    ...(tier !== "all" ? [tier] : []),
    ...(scoreType !== "auto" ? [STAGE_SHORT_LABELS[scoreType as keyof typeof STAGE_SHORT_LABELS] ?? "Custom score"] : []),
    ...(stageFilter !== "all" ? [stageFilter === "dd" ? "Drafted" : stageFilter === "preDraft" ? "Pre-draft" : "Raw-only"] : []),
    ...(outcomeFilter !== "all" ? [outcomeFilter === "HIT" ? "Hits" : outcomeFilter === "RP" ? "Pushes" : outcomeFilter === "MISS" ? "Misses" : "Unresolved"] : []),
    ...(showOutcomes ? ["Outcomes shown"] : []),
    ...(showMarket ? ["Market compare"] : []),
  ];

  return (
    <div>
      <PullToRefreshIndicator pullDistance={pullDistance} threshold={threshold} refreshing={refreshing} />
      {/* TOOLBAR */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-tertiary" />
          <input
            type="search"
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            placeholder="Search player or school"
            aria-label="Search player or school"
            className="h-10 w-full rounded-lg border border-border-strong bg-surface py-0 pl-9 pr-3 text-base text-ink md:text-sm placeholder:text-ink-tertiary transition-colors duration-150 focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/10"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex h-10 rounded-lg border border-border-strong bg-surface p-0.5" role="group" aria-label="Quarterback format">
              {(["1QB", "SUPERFLEX"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => {
                    const nextFormat: LeagueFormat = format === "1QB_TEP" || format === "SUPERFLEX_TEP"
                      ? (value === "SUPERFLEX" ? "SUPERFLEX_TEP" : "1QB_TEP")
                      : value;
                    applyFormat(nextFormat);
                  }}
                  className={cn(
                    "h-full whitespace-nowrap rounded-lg px-2.5 text-[13px] font-semibold transition-colors sm:px-3",
                    (format === value || (value === "1QB" && format === "1QB_TEP") || (value === "SUPERFLEX" && format === "SUPERFLEX_TEP"))
                      ? "bg-accent text-white" : "text-ink-secondary hover:text-ink"
                  )}
                  aria-pressed={format === value || (value === "1QB" && format === "1QB_TEP") || (value === "SUPERFLEX" && format === "SUPERFLEX_TEP")}
                >
                  {value === "1QB" ? "1 QB" : "Superflex"}
                </button>
              ))}
            </div>

          <div className="inline-flex h-10 rounded-lg border border-border-strong bg-surface p-0.5">
            <button
              type="button"
              onClick={() => {
                const checked = !(format === "1QB_TEP" || format === "SUPERFLEX_TEP");
                const isSF = format === "SUPERFLEX" || format === "SUPERFLEX_TEP";
                const nextFormat: LeagueFormat = checked
                  ? (isSF ? "SUPERFLEX_TEP" : "1QB_TEP")
                  : (isSF ? "SUPERFLEX" : "1QB");
                applyFormat(nextFormat);
              }}
              aria-pressed={format === "1QB_TEP" || format === "SUPERFLEX_TEP"}
              className={cn(
                "h-full whitespace-nowrap rounded-lg px-3 text-[13px] font-semibold transition-colors duration-150",
                format === "1QB_TEP" || format === "SUPERFLEX_TEP"
                  ? "bg-accent text-white"
                  : "text-ink-secondary hover:text-ink"
              )}
            >
              TEP
            </button>
          </div>


          <div className="hidden sm:contents">
          <ScoreTypeSelect value={scoreType} onChange={handleScoreTypeChange} autoStage={autoSelectorStage} />

          {positionSelect}

          {filtersActive && (
            <button
              onClick={clearFilters}
              className="flex h-10 items-center gap-1.5 rounded-lg border border-border px-3 text-sm text-ink-secondary transition-colors duration-150 hover:border-accent/50 hover:text-accent"
            >
              <X className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
          </div>

          <button
            type="button"
            onClick={() => setFiltersOpen(true)}
            aria-haspopup="dialog"
            className="ml-auto inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg border border-border-strong bg-surface px-3 text-sm font-medium text-ink transition-colors hover:border-accent/50 sm:hidden"
          >
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
            Filters
            {mobileActiveCount > 0 && <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-[11px] font-semibold text-white">{mobileActiveCount}</span>}
          </button>
        </div>
      </div>

      {/* Phones: what's applied, at a glance; tapping opens the sheet. */}
      <button type="button" onClick={() => setFiltersOpen(true)} className="mt-3 flex flex-wrap gap-1.5 text-left sm:hidden" aria-label="Edit sort and filters">
        {mobileSummary.map((label) => (
          <span key={label} className="rounded-full bg-surface-raised px-2.5 py-1 text-xs font-medium text-ink-secondary">{label}</span>
        ))}
      </button>

      {schoolFilter && (
        <div className="mt-3">
          <button
            type="button"
            onClick={() => setResearchFilter("school", "all")}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-accent/40 bg-accent/10 px-3 text-sm font-medium text-accent transition-colors hover:bg-accent/15"
            aria-label={`Remove school filter ${schoolFilter}`}
          >
            School: {schoolFilter}
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div id="rankings-advanced-filters" className="mt-3 hidden flex-wrap items-center gap-3 text-xs sm:flex">
        {advancedControls}
      </div>

      {filtersOpen && (
        <DialogSurface onClose={() => setFiltersOpen(false)} aria-label="Sort and filter" className="fixed inset-0 z-[100] flex items-end bg-ink/45 sm:hidden" onClick={(e) => { if (e.target === e.currentTarget) setFiltersOpen(false); }}>
          <div className="max-h-[90svh] w-full overflow-y-auto rounded-t-2xl bg-surface px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-8px_30px_rgba(0,0,0,.12)]">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border-strong" aria-hidden="true" />
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-2xl uppercase text-ink">Sort &amp; filter</h2>
              {filtersActive && <button type="button" onClick={clearFilters} className="min-h-11 px-1 text-sm font-medium text-accent">Reset</button>}
            </div>
            <div className="filter-sheet mt-2 grid gap-4 text-sm [&_label.relative]:w-full [&_select]:w-full">
              <div>
                <FilterSelect label="Sort by" value={sortKey} onChange={(e) => handleSortSelect(e.target.value as SortKey)}>
                  {mobileSortOptions.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </FilterSelect>
              </div>
              <div>
                <ScoreTypeSelect value={scoreType} onChange={handleScoreTypeChange} autoStage={autoSelectorStage} />
              </div>
              <div>
                {positionSelect}
              </div>
              <div className="grid gap-4 [&>label.flex]:min-h-11">
                {advancedControls}
              </div>
            </div>
            <button type="button" onClick={() => setFiltersOpen(false)} className="mt-5 h-12 w-full rounded-xl bg-accent text-[15px] font-semibold text-white">
              {listLoading ? "Show players" : <>Show {totalCount.toLocaleString("en-US")} {totalCount === 1 ? "player" : "players"}</>}
            </button>
          </div>
        </DialogSurface>
      )}
      <p className="mt-4 font-mono tabular-nums text-xs text-ink-tertiary" aria-live="polite">
        {listLoading ? "Loading players…" : totalCount === 0 ? "0 results" : `Showing ${rangeStart}–${rangeEnd} of ${totalCount.toLocaleString("en-US")}`}
      </p>
      <div ref={rankingsListTopRef} id="rankings-list-top" className="scroll-mt-24" />
      <div className="mt-3 hidden overflow-x-auto rounded-lg border border-border sm:block">
        <table className="w-full min-w-0 border-collapse text-sm sm:min-w-[700px]">
          <thead>
            <tr className="bg-surface-raised">
              <th scope="col" className="w-8 px-1.5 sm:px-2">
                <span className="sr-only">Watchlist</span>
              </th>
              <SortTh
                label="Rank"
                active={sortKey === "rank"}
                dir={sortDir}
                onClick={() => handleSort("rank")}
                className="w-9 px-1.5 text-left sm:w-16 sm:px-4"
              />
              <SortTh
                label="Player"
                active={sortKey === "name"}
                dir={sortDir}
                onClick={() => handleSort("name")}
                className="min-w-[96px] px-1.5 text-left sm:min-w-[200px] sm:px-4 lg:w-[36%]"
              />
              <SortTh
                label="Pos"
                active={sortKey === "position"}
                dir={sortDir}
                onClick={() => handleSort("position")}
                className="px-1.5 text-left sm:px-4"
              />
              <SortTh
                label="School"
                active={sortKey === "school"}
                dir={sortDir}
                onClick={() => handleSort("school")}
                // With a Class column too, tablets can't fit every column,
                // so School folds under the player's name until lg.
                className={cn("hidden px-2 text-left sm:px-4", showClassColumn ? "lg:table-cell" : "sm:table-cell")}
              />
              {showClassColumn && (
                <SortTh
                  label="Class"
                  active={sortKey === "draftClass"}
                  dir={sortDir}
                  onClick={() => handleSort("draftClass")}
                  className="hidden px-1.5 text-left sm:table-cell sm:px-4"
                />
              )}
              {showScores && (
                <SortTh
                  label={scoreColumnLabel}
                  active={sortKey === scoreSortKey}
                  dir={sortDir}
                  onClick={() => handleSort(scoreSortKey)}
                  className="px-1.5 text-right sm:px-4"
                />
              )}
              {showScores && <SortTh
                label="Tier"
                active={sortKey === "tier"}
                dir={sortDir}
                onClick={() => handleSort("tier")}
                className="px-1.5 text-left sm:px-4"
              />}
            </tr>
          </thead>
          <tbody>
            {pageItems.length === 0 ? (
              <tr>
                <td colSpan={columnCount} className="px-6 py-16 text-center">
                  <div className="flex flex-col items-center gap-3">
                    {listLoading ? (
                      <p role="status" className="text-sm font-medium text-ink-secondary">Loading players…</p>
                    ) : <Inbox className="h-6 w-6 text-ink-tertiary" strokeWidth={1.5} />}
                    {listLoading ? null : filtersActive ? (
                      <>
                        <p className="text-sm font-medium text-ink-secondary">
                          No prospects match your filters.
                        </p>
                        <button
                          onClick={clearFilters}
                          className="font-headline text-sm uppercase text-accent hover:underline"
                        >
                          Clear filters
                        </button>
                      </>
                    ) : (
                      <>
                        <p className="text-sm font-medium text-ink-secondary">
                          Rankings haven&apos;t been published yet.
                        </p>
                        <p className="max-w-xs text-xs leading-relaxed text-ink-tertiary">
                          Grading is still in progress. Check back once the
                          model goes live.
                        </p>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ) : (
              pageItems.map((p, idx) => {
                const globalIndex = (safePage - 1) * PAGE_SIZE + idx; // 0-based
                // The player's own fixed rank — never the row's position
                // within whatever's currently filtered/searched/paginated
                // into view, so searching for one player never relabels
                // them as "#1". globalIndex is only a last-resort fallback
                // for the rare prospect with no rank data at all.
                const pick = rawScoreRankMap?.get(p.id) ?? collectionRankMap?.get(p.id) ?? (p.hasDraftData === true ? getRankForFormat(p, format) : pathname === "/players" ? scopedRankMap.get(p.id) : undefined);
                const round = Math.ceil((pick ?? 0) / 12);
                const isRoundBoundary =
                  dividersActive && pick !== undefined && pick > 1 && (pick - 1) % 12 === 0;
                // Only 4 real rounds exist. The boundary where round 5
                // would start becomes a single "Waiver Wire" marker
                // instead, and no further round lines appear after it.
                const isRoundStart = isRoundBoundary && round <= 4;
                const isWaiverWireStart = isRoundBoundary && round === 5;

                const prevP = idx > 0 ? pageItems[idx - 1] : null;
                const currentTier = displayedTier(p, format, earlyWatchMode, scoreType);
                const prevTier = prevP ? displayedTier(prevP, format, earlyWatchMode, scoreType) : currentTier;
                const isRankOrdered = sortKey === "rank" || (earlyWatchMode && sortKey === "preDraftScore");
                const isPreDraftStart = !!groupPreDraft && sortKey === "rank" && p.hasDraftData !== true && prevP?.hasDraftData === true;
                const isTierChange =
                  showBigBoardDividers &&
                  isRankOrdered &&
                  !isRoundStart &&
                  !isWaiverWireStart &&
                  currentTier !== prevTier &&
                  idx > 0;

                return (
                  <Fragment key={p.id}>
                    {isRoundStart && (
                      <tr>
                        <td colSpan={columnCount} className="border-t-2 border-accent/60 bg-accent/5 px-4 py-1.5">
                          <span className="font-tech text-[11px] font-semibold uppercase tracking-widest2 text-accent">
                            Round {round} · Pick {pick}
                          </span>
                        </td>
                      </tr>
                    )}
                    {isWaiverWireStart && (
                      <tr>
                        <td colSpan={columnCount} className="border-t-2 border-accent/60 bg-accent/5 px-4 py-1.5">
                          <span className="font-tech text-[11px] font-semibold uppercase tracking-widest2 text-accent">
                            Waiver Wire
                          </span>
                        </td>
                      </tr>
                    )}
                    {isPreDraftStart && (
                      <tr>
                        <td colSpan={columnCount} className="border-t border-border bg-surface-raised px-4 py-2">
                          <span className="font-tech text-[11px] font-semibold uppercase tracking-widest2 text-ink-tertiary">Pre-draft classes</span>
                          <span className="ml-1.5 text-[11px] text-ink-tertiary">· Pre-Draft Score</span>
                        </td>
                      </tr>
                    )}
                    <tr
                      className={cn(
                        "group border-t border-border transition-colors duration-150 hover:bg-surface-raised",
                        isTierChange && "border-t-2"
                      )}
                      style={isTierChange && currentTier ? { borderTopColor: getTierColor(currentTier) } : undefined}
                    >
                      <td
                        className="w-8 border-l-[3px] px-1.5 py-4 sm:px-2"
                        style={{ borderLeftColor: currentTier && !isFutureProspect(p) ? getTierColor(currentTier) : "transparent" }}
                      >
                        <WatchlistButton prospectId={p.id} />
                      </td>
                      <td className="w-9 px-1.5 py-4 font-data text-ink-tertiary sm:w-16 sm:px-4">{pick ?? "—"}{/* A year under the rank marks a within-class rank; DD rows need no tag (the score already says DD). */}{rankScope !== "collection" && p.hasDraftData !== true && <span className="block text-[11px]">{p.draftClass}</span>}</td>
                      <td className="min-w-[96px] px-1.5 py-4 font-semibold text-ink sm:min-w-[200px] sm:px-4">
                        {/* Was prefetch={false} — that fully disables
                            Next's own viewport-based prefetching (it
                            has its own IntersectionObserver internally,
                            same idea as PhotoPrefetchTrigger above,
                            just built-in), which meant every click
                            started completely cold. Player profile
                            pages are force-dynamic (never cached —
                            deliberate, so a format toggle always shows
                            live, non-stale scores), so this can't
                            prefetch the actual dynamic page data
                            either way. What it does still get for
                            free: the destination route's JS bundle,
                            which Next prefetches regardless of a
                            route's dynamic/caching status — real, if
                            partial, head start on every navigation. */}
                        <Link
                          href={playerHref(p.id, format)}
                          className="hover:text-accent hover:underline"
                        >
                          {p.name}
                        </Link>
                        {(showOutcomes || outcomeFilter !== "all") && <span className="ml-2 text-[11px] text-ink-tertiary">{p.hitMiss ?? outcomeText(p.finish) ?? "Unresolved"}</span>}
                        {marketGaps?.get(p.id) && <MarketGapTag gap={marketGaps.get(p.id)!.gap} />}
                        <PhotoPrefetchTrigger photoUrl={p.photoUrl} />
                        {showClassColumn && p.school && (
                          <span className="mt-0.5 flex items-center gap-1 text-xs font-normal text-ink-tertiary lg:hidden">
                            <SchoolLogo url={p.schoolLogoUrl} size={12} />
                            {p.school}
                          </span>
                        )}
                      </td>
                      <td className="px-1.5 py-4 sm:px-4">
                        <Badge tone="neutral" className="px-2.5 py-0.5 font-mono text-[11px] tracking-wide">{p.position}</Badge>
                      </td>
                      <td className={cn("hidden px-2 py-4 text-ink-secondary sm:px-4", showClassColumn ? "lg:table-cell" : "sm:table-cell")}>
                        <span className="flex items-center gap-1.5">
                          <SchoolLogo url={p.schoolLogoUrl} size={16} />
                          {p.school ?? "—"}
                        </span>
                      </td>
                      {showClassColumn && (
                        <td className="hidden px-1.5 py-4 font-data text-ink-secondary sm:table-cell sm:px-4">
                          {p.draftClass ? (
                            <Link href={`/classes/${p.draftClass}`} prefetch={false} className="font-data hover:text-accent hover:underline">
                              {p.draftClass}
                            </Link>
                          ) : (
                            "—"
                          )}
                        </td>
                      )}
                      {showScores && (
                        <td className="px-1.5 py-4 text-right sm:px-4">
                          <div className="flex flex-col items-end gap-1.5">
                            <div>
                              <span
                                className="font-data text-base font-bold sm:text-lg"
                                style={{ color: currentTier ? getTierTextColor(currentTier) : undefined }}
                              >
                                {scoreValue(p)?.toFixed(1) ?? unavailableText(p)}
                              </span>
                              {scoreStageTag(p) && <span className="ml-1 text-[11px] font-semibold uppercase text-ink-tertiary">{scoreStageTag(p)}</span>}
                            </div>
                            <ScoreBar value={scoreValue(p)} color={currentTier ? getTierColor(currentTier) : undefined} />
                          </div>
                        </td>
                      )}
                      {showScores && <td className="px-1.5 py-4 sm:px-4">{currentTier ? <TierBadge tier={currentTier} perfectScore={isGenerationalScore(scoreValue(p))} /> : "—"}</td>}
                    </tr>
                  </Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* MOBILE CARD LIST — below sm, replaces the table above entirely. */}
      <div className="mt-3 sm:hidden">
        {pageItems.length === 0 ? (
          <div className="border border-border px-6 py-16 text-center">
            <div className="flex flex-col items-center gap-3">
              {listLoading ? (
                <p role="status" className="text-sm font-medium text-ink-secondary">Loading players…</p>
              ) : <Inbox className="h-6 w-6 text-ink-tertiary" strokeWidth={1.5} />}
              {listLoading ? null : filtersActive ? (
                <>
                  <p className="text-sm font-medium text-ink-secondary">
                    No prospects match your filters.
                  </p>
                  <button
                    onClick={clearFilters}
                    className="font-headline text-sm uppercase text-accent hover:underline"
                  >
                    Clear filters
                  </button>
                </>
              ) : (
                <>
                  <p className="text-sm font-medium text-ink-secondary">
                    Rankings haven&apos;t been published yet.
                  </p>
                  <p className="max-w-xs text-xs leading-relaxed text-ink-tertiary">
                    Grading is still in progress. Check back once the model goes live.
                  </p>
                </>
              )}
            </div>
          </div>
        ) : (
          <div className="border border-border">
            {pageItems.map((p, idx) => {
              const globalIndex = (safePage - 1) * PAGE_SIZE + idx;
              const pick = rawScoreRankMap?.get(p.id) ?? collectionRankMap?.get(p.id) ?? (p.hasDraftData === true ? getRankForFormat(p, format) : pathname === "/players" ? scopedRankMap.get(p.id) : undefined);
              const round = Math.ceil((pick ?? 0) / 12);
              const isRoundBoundary =
                dividersActive && pick !== undefined && pick > 1 && (pick - 1) % 12 === 0;
              const isRoundStart = isRoundBoundary && round <= 4;
              const isWaiverWireStart = isRoundBoundary && round === 5;

              const prevP = idx > 0 ? pageItems[idx - 1] : null;
              const currentTier = displayedTier(p, format, earlyWatchMode, scoreType);
              const prevTier = prevP ? displayedTier(prevP, format, earlyWatchMode, scoreType) : currentTier;
              const isRankOrdered = sortKey === "rank" || (earlyWatchMode && sortKey === "preDraftScore");
                const isPreDraftStart = !!groupPreDraft && sortKey === "rank" && p.hasDraftData !== true && prevP?.hasDraftData === true;
              const isTierChange =
                showBigBoardDividers &&
                isRankOrdered &&
                !isRoundStart &&
                !isWaiverWireStart &&
                currentTier !== prevTier &&
                idx > 0;

              return (
                <Fragment key={p.id}>
                  {isRoundStart && (
                    <div className="border-t-2 border-accent/60 bg-accent/5 px-3 py-1.5">
                      <span className="font-tech text-[11px] font-semibold uppercase tracking-widest2 text-accent">
                        Round {round} · Pick {pick}
                      </span>
                    </div>
                  )}
                  {isWaiverWireStart && (
                    <div className="border-t-2 border-accent/60 bg-accent/5 px-3 py-1.5">
                      <span className="font-tech text-[11px] font-semibold uppercase tracking-widest2 text-accent">
                        Waiver Wire
                      </span>
                    </div>
                  )}
                  {isTierChange && (
                    <div
                      className="border-t-2"
                      style={{ borderColor: currentTier ? getTierColor(currentTier) : undefined }}
                    />
                  )}
                  {isPreDraftStart && (
                    <div className="border-t border-border bg-surface-raised px-3 py-2">
                      <span className="font-tech text-[11px] font-semibold uppercase tracking-widest2 text-ink-tertiary">Pre-draft classes</span>
                      <span className="ml-1.5 text-[11px] text-ink-tertiary">· Pre-Draft Score</span>
                    </div>
                  )}
                  <div
                    className="flex items-center gap-3 border-t border-l-[3px] border-border px-3 py-2.5 first:border-t-0"
                    style={{ borderLeftColor: currentTier && !isFutureProspect(p) ? getTierColor(currentTier) : "transparent" }}
                  >
                    {/* Compact row: rank, bookmark, name with position · school ·
                        class · tier on one line, score on the right. A
                        generational score (the gold-outlined Elite badge on
                        desktop) is marked here with a gold rank instead. */}
                    {showScores && pick !== undefined && isGenerationalScore(scoreValue(p)) ? (
                      <span className="relative w-7 shrink-0 text-center font-data text-xs font-bold text-gold-text" title="Generational score">
                        {pick}
                        <span aria-hidden="true" className="absolute -bottom-1 left-1/2 h-0.5 w-3.5 -translate-x-1/2 rounded-full bg-[#FACC15]" />
                      </span>
                    ) : (
                      <span className="w-7 shrink-0 text-center font-data text-xs text-ink-tertiary">{pick}</span>
                    )}
                    <WatchlistButton prospectId={p.id} className="shrink-0" />
                    <Link href={playerHref(p.id, format)} className="min-w-0 flex-1 active:opacity-60">
                      <p className="truncate text-sm font-semibold text-ink hover:text-accent hover:underline">
                        {p.name}
                      </p>
                      <p className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-ink-tertiary">
                        <span className="shrink-0 font-medium text-ink-secondary">{p.position}</span>
                        <span className="flex min-w-0 items-center gap-1 truncate">
                          {p.school && (
                            <>
                              · <SchoolLogo url={p.schoolLogoUrl} size={12} /> {p.school}
                            </>
                          )}
                          {showClassColumn && p.draftClass && <> · {p.draftClass}</>}
                        </span>
                        {showScores && currentTier && (
                          <span className="shrink-0 font-semibold" style={{ color: getTierTextColor(currentTier) }}>
                            · {currentTier}
                          </span>
                        )}
                        {marketGaps?.get(p.id) && <MarketGapTag gap={marketGaps.get(p.id)!.gap} />}
                      </p>
                    </Link>
                    {showScores && (
                      <span
                        className="shrink-0 font-data text-base font-bold tabular-nums"
                        style={{ color: currentTier ? getTierTextColor(currentTier) : undefined }}
                      >
                        {/* Devy/undrafted prospects show their real
                            Pre-Draft Score here, the desktop table
                            has a separate column for this, but the
                            condensed mobile card only has room for
                            one number, so it needs to actually be a
                            number rather than falling back to "TBD"
                            with no score visible anywhere on mobile. */}
                        {scoreValue(p)?.toFixed(1) ?? unavailableText(p)}
                        {scoreStageTag(p) && <span className="ml-1 text-[11px] font-semibold uppercase text-ink-tertiary">{scoreStageTag(p)}</span>}
                      </span>
                    )}
                  </div>
                  <PhotoPrefetchTrigger photoUrl={p.photoUrl} />
                </Fragment>
              );
            })}
          </div>
        )}
      </div>

      {/* PAGINATION */}
      <div className="mt-6 flex flex-col items-center gap-4 sm:flex-row sm:justify-between">
        <p className="font-mono text-xs text-ink-tertiary">
          Page {safePage} of {totalPages}
        </p>
        <Pagination page={safePage} totalPages={totalPages} onPageChange={setPage} />
      </div>
    </div>
  );
}

function SortTh({
  label,
  active,
  dir,
  onClick,
  className,
}: {
  label: ReactNode;
  active: boolean;
  dir: "asc" | "desc";
  onClick: () => void;
  className?: string;
}) {
  return (
    <th
      scope="col"
      aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"}
      className={cn("border-b-2 border-border-strong px-4 py-3", className)}
    >
      <button
        onClick={onClick}
        className={cn(
          "flex items-center gap-1.5 p-1.5 -m-1.5 font-mono xl:whitespace-nowrap text-[11px] font-medium uppercase tracking-widest2 transition-colors duration-150",
          className?.includes("text-right") && "ml-auto",
          active ? "text-accent" : "text-ink-tertiary hover:text-ink"
        )}
      >
        {label}
        {active ? (
          dir === "asc" ? (
            <ArrowUp className="h-3 w-3" />
          ) : (
            <ArrowDown className="h-3 w-3" />
          )
        ) : (
          <ArrowUpDown className="h-3 w-3 opacity-40" />
        )}
      </button>
    </th>
  );
}
