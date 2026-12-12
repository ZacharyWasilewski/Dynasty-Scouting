"use client";

import { playerScoreStage, tierHistoryLabel } from "@/lib/scoreStage";
import { validDraftCheckpoint } from "@/lib/draftCheckpoint";
import { DialogSurface } from "@/components/ui/DialogSurface";
import { useConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  Bookmark,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Filter,
  Link2,
  Pause,
  Play,
  Search,
  Sparkles,
  Trophy,
  X,
} from "@/components/ui/SiteIcons";
import type { Prospect, Tier } from "@/types/prospect";
import { buildRanksWithinCollection, type LeagueFormat } from "@/lib/ddScore";
import { setMockDraftStep } from "@/lib/mockDraftStep";
import { playOnClockSound, playPickSound, playTickSound } from "@/lib/mockDraftSounds";
import {
  type CommunityPlayer,
  type MockEngine,
  type MockLeagueSize,
  type MockPick,
  type MockPickTimer,
  type MockQBFormat,
  type MockSettings,
  type MockTEFormat,
  formatPick,
  deriveIsUserTurn,
  deriveManualEntryLimit,
  getCommunityFormatKey,
  getCommunityFormatLabel,
  getPickGrade,
  overallDraftGrade,
  MOCK_MAX_ROUNDS,
  computeDDValueCaptured,
  getScoreForFormat,
  getTierForFormat,
  normalizePlayerName,
  weightedRandomPick,
  isDraftComplete,
  availableQueue,
} from "@/lib/mockDraft";
import { cn } from "@/lib/utils";
import { playerMatches } from "@/lib/search";
import { getGlobalFormat, reportFormatUsed } from "@/lib/globalFormat";
import { track } from "@/lib/track";
import { MockDraftPlayerCard } from "@/components/mockDraft/MockDraftPlayerCard";
import { getTierColor, getTierTextColor } from "@/lib/tiers";
import { useAuth } from "@/components/auth/AuthProvider";
// Everything below is content that used to be defined inline in this
// same file, before it was split up (this file was 2,200+ lines, by
// far the largest component on the site) — see each import's own
// file for why it was a safe, self-contained piece to move.
import { AvailablePlayerRow } from "@/components/mockDraft/AvailablePlayerRow";
import { Button } from "@/components/ui/Button";
import { Segment, EngineCard, DraftTypeCard, Stat } from "@/components/mockDraft/MockDraftSetupControls";
import { ResultsScreen } from "@/components/mockDraft/MockDraftResultsScreen";
import {
  gradeTone,
  communityLookupKey,
  engineLabel,
  engineLabelShort,
  parsePickTimer,
  formatPickTimerLabel,
  formatCountdown,
  playerRankLabel,
  POSITION_CLASS,
  POSITION_DOT,
  POSITION_ORDER,
} from "@/lib/mockDraftFormat";


interface PositionNeedSnapshot {
  position: string;
  needScore: number;
}

interface SyncedTeamNeeds {
  leagueName: string;
  teamName: string;
  /** Kept alongside the needs snapshot so the real-pick-order feature
   *  below can fetch draft ownership for this same league/team
   *  without a second round-trip to re-discover which team is
   *  synced. */
  leagueId: string;
  rosterId: number;
  /** Full per-position snapshot from the moment this team was
   *  synced — kept (not just a flat list of "needy" positions) so
   *  the in-draft suggestion logic below can compare positions
   *  against each other as picks are made. See isPositionSuggested. */
  needs: PositionNeedSnapshot[];
  /** True when every tracked position was already at/above the
   *  needScore threshold (i.e. no real needs) — "Suggested" falls
   *  back to Best Player Available rather than showing nothing. */
  bpaMode: boolean;
  /** The real league's actual scoring format, detected from Sleeper
   *  at sync time — see isTepLeague in lib/teamNeeds.ts. Applied to
   *  qbFormat/teFormat automatically on sync (see the fetch effect
   *  below), so a synced draft defaults to matching the real league
   *  instead of whatever was last selected. */
  qbFormat: MockQBFormat;
  teFormat: MockTEFormat;
}

/**
 * Whether a position should keep showing up under "Suggested" given
 * the picks the user has actually made so far this mock. This is
 * what makes the tab evolve mid-draft instead of staying frozen at
 * the Team Sync snapshot taken before the draft started:
 *
 * - Never a real need to begin with (needScore <= 0) → never shown.
 * - A real need, never yet drafted → always shown.
 * - Drafted twice already → dropped regardless of how big the
 *   original gap was (assume two rookies is enough for anyone).
 * - Drafted exactly once → stays shown only if it was a clearly
 *   bigger need than every other remaining need (at least double).
 *   A modest lead (e.g. a 47th-percentile need vs. a 56th-percentile
 *   one) is treated as "one pick reasonably addressed this," so it
 *   drops off in favor of the other need; a large lead (e.g. 20th
 *   percentile vs. 58th) means one rookie clearly wasn't enough to
 *   close the gap, so it keeps being suggested.
 */
function isPositionStillSuggested(
  position: string,
  syncedNeeds: SyncedTeamNeeds,
  draftedCounts: Record<string, number>
): boolean {
  const thisNeed = syncedNeeds.needs.find((n) => n.position === position);
  if (!thisNeed || thisNeed.needScore <= 0) return false;

  const draftedCount = draftedCounts[position] ?? 0;
  if (draftedCount === 0) return true;
  if (draftedCount >= 2) return false;

  const otherMaxNeed = Math.max(
    0,
    ...syncedNeeds.needs.filter((n) => n.position !== position && n.needScore > 0).map((n) => n.needScore)
  );
  if (otherMaxNeed === 0) return true;
  return thisNeed.needScore >= otherMaxNeed * 2;
}


export function MockDraftExperience({
  classProspectsByYear,
  defaultClassYear,
  tierHitRatesByFormat,
}: {
  /** Prospects for every mockable class, keyed by draft class year. */
  classProspectsByYear: Record<string, Prospect[]>;
  defaultClassYear: string;
  /** Real tier hit rates for every league format — keyed by LeagueFormat,
   *  then by "${position}:${tier}". Computed server-side from the full
   *  historical pool; see app/mock-draft/page.tsx. */
  tierHitRatesByFormat: Record<string, Record<string, number | null>>;
}) {
  const [sessionProspects, setSessionProspects] = useState<Prospect[] | null>(null);
  const [checkpointReady, setCheckpointReady] = useState(false);
  const [recoveryNotice, setRecoveryNotice] = useState("");
  const [draftId, setDraftId] = useState("");
  const [classYear, setClassYear] = useState<string>(defaultClassYear);
  const availableClassYears = useMemo(
    () => Object.keys(classProspectsByYear).sort((a, b) => Number(a) - Number(b)),
    [classProspectsByYear]
  );
  const initialProspects = useMemo(
    () => sessionProspects ?? classProspectsByYear[classYear] ?? [],
    [classProspectsByYear, classYear, sessionProspects]
  );
  // Future/devy classes (no real NFL draft has happened yet) have no
  // Community Rankings source and no DD Score — see getScoreForFormat's
  // Pre-Draft Score fallback in lib/mockDraft.ts for the scoring side.
  const isPreDraftClass = initialProspects.length > 0 && initialProspects.every((p) => p.hasDraftData !== true);

  const [mode, setMode] = useState<"new" | "existing" | null>(null);
  const [step, setStep] = useState<"setup" | "draft" | "results">("setup");
  // Reported directly: once a draft finished, the board itself became
  // completely unreachable — step === "results" short-circuits to a
  // separate recap screen before the board's own JSX ever renders.
  // The board is driven entirely by the picks array regardless of
  // step, and every pick-making interaction on it (canPick, isUserTurn)
  // already correctly evaluates to false once every pick number has
  // been used — deriveIsUserTurn in lib/mockDraft.ts returns false for
  // any currentOverall beyond the user's fixed set of pick numbers.
  // That means simply letting the board render after completion is
  // safely read-only already, with no risk of a new pick being made;
  // this toggle is the only piece that was actually missing.
  const [viewingBoardAfterComplete, setViewingBoardAfterComplete] = useState(false);

  // Broadcasts to BottomTabBar, which lives in the root layout —
  // outside this component's own tree, so it can't read `step`
  // directly. Cleared on unmount so navigating away from /mock-draft
  // never leaves a stale "setup" signal behind for some other route.
  useEffect(() => {
    setMockDraftStep(step);
    return () => setMockDraftStep(null);
  }, [step]);
  const { user } = useAuth();
  const [syncedNeeds, setSyncedNeeds] = useState<SyncedTeamNeeds | null>(null);
  // Reported directly: Need badges and Best-Fit suggestions were
  // showing up even for someone who never asked to use their synced
  // team for this specific draft. The underlying fetch (a few lines
  // below) was never actually gated by anything beyond "is this user
  // logged in" — if they'd ever connected a Sleeper team via Team
  // Sync at any point, every mock draft they ran afterward silently
  // used it, with no per-draft way to say "not for this one." This
  // defaults to true (matches the existing behavior for anyone who
  // hasn't complained about it) but gives an explicit opt-out in the
  // setup banner below. activeSyncedNeeds, not raw syncedNeeds, is
  // what every recommendation/suggestion feature reads from now — the
  // setup banner itself still reads raw syncedNeeds, since "you are
  // connected, but not using it right now" is a more honest thing to
  // tell someone than pretending they were never connected at all.
  // Was two separate toggles — "Use my team needs" and "Use real
  // pick order" — both tied to the same Team Sync connection, but
  // independently switchable, which meant a user could end up in an
  // ambiguous state (needs badges active, turn order still generic,
  // or vice versa) that didn't map to anything they'd deliberately
  // chosen. Reported directly: this should be one switch, either
  // both on or both off. Defaulting to false, not true — real pick
  // order changes the team-count preset and turn order itself (a
  // structural effect, not just badges), and that was deliberately
  // never a silent default before merging; the more conservative of
  // the two original defaults is the one that should survive the
  // merge, not the less consequential one.
  const [useSyncedNeedsForDraft, setUseSyncedNeedsForDraft] = useState(false);
  const activeSyncedNeeds = useSyncedNeedsForDraft ? syncedNeeds : null;
  const useRealPickOrder = useSyncedNeedsForDraft;
  const [realOrderLoading, setRealOrderLoading] = useState(false);
  const [realOrderPicks, setRealOrderPicks] = useState<
    { overall: number; round: number; slot: number; teamName: string; isUser: boolean }[] | null
  >(null);
  // Set when the real draft order genuinely can't be known yet — a
  // rookie class's slot order comes from the FULL FINAL standings of
  // the season right before it, which doesn't exist until that
  // season actually concludes. See the "draft-order" action in
  // app/api/sleeper/route.ts for the exact check.
  const [realOrderNotDetermined, setRealOrderNotDetermined] = useState<{ leagueSeason: string; leagueStatus: string } | null>(null);

  useEffect(() => {
    if (stepRef.current !== "setup") return;
    if (!useRealPickOrder || !syncedNeeds) {
      setRealOrderPicks(null);
      setRealOrderNotDetermined(null);
      return;
    }
    setRealOrderLoading(true);
    setRealOrderNotDetermined(null);
    fetch(
      `/api/sleeper?action=draft-order&leagueId=${syncedNeeds.leagueId}&rosterId=${syncedNeeds.rosterId}&season=${classYear}&rounds=4`
    )
      .then((res) => res.json())
      .then((data: { teams?: number; picks?: typeof realOrderPicks; notDetermined?: boolean; leagueSeason?: string; leagueStatus?: string }) => {
        if (stepRef.current !== "setup") return;
        if (data.notDetermined) {
          setRealOrderPicks(null);
          setRealOrderNotDetermined({ leagueSeason: data.leagueSeason ?? "", leagueStatus: data.leagueStatus ?? "unknown" });
          return;
        }
        if (!data.picks) return;
        setRealOrderPicks(data.picks);
        if (data.teams && (data.teams === 8 || data.teams === 10 || data.teams === 12 || data.teams === 14 || data.teams === 16)) {
          setTeams(data.teams);
        }
      })
      .catch(() => setRealOrderPicks(null))
      .finally(() => setRealOrderLoading(false));
  }, [useRealPickOrder, syncedNeeds, classYear]);

  // The set of overall pick numbers that are actually the synced
  // user's, after real trades — replaces the simple "I pick from
  // slot N every round" assumption everywhere it matters below.
  const userPickNumbers = useMemo(() => {
    if (!realOrderPicks) return null;
    return new Set(realOrderPicks.filter((p) => p.isUser).map((p) => p.overall));
  }, [realOrderPicks]);
  useEffect(() => {
    if (!user) return;
    // Uses whichever synced team was touched most recently (the
    // "saved" list is ordered newest-first) — this account-backed
    // sync is what Team Sync now persists, replacing the old
    // per-browser localStorage version of this same feature.
    fetch("/api/sleeper?action=saved")
      .then((res) => res.json())
      .then((data) => {
        const mostRecent = data.teams?.[0];
        if (!mostRecent) return;
        return fetch(`/api/sleeper?action=needs&leagueId=${mostRecent.leagueId}&rosterId=${mostRecent.rosterId}`)
          .then((res) => res.json())
          .then((needsData) => {
            if (!needsData.needs || stepRef.current !== "setup") return;
            const needs: PositionNeedSnapshot[] = needsData.needs.map((n: { position: string; needScore: number }) => ({
              position: n.position,
              needScore: n.needScore,
            }));
            const detectedQbFormat: MockQBFormat = needsData.format === "SUPERFLEX" ? "SUPERFLEX" : "1QB";
            const detectedTeFormat: MockTEFormat = needsData.teFormat === "TEP" ? "TEP" : "STANDARD";
            setSyncedNeeds({
              leagueName: needsData.leagueName,
              teamName: needsData.teamName,
              leagueId: mostRecent.leagueId,
              rosterId: mostRecent.rosterId,
              needs,
              bpaMode: needs.every((n) => n.needScore <= 0),
              qbFormat: detectedQbFormat,
              teFormat: detectedTeFormat,
            });
            // Applied automatically, not just stored for later — a
            // synced draft should default to matching the real
            // league's actual scoring, not whatever format happened
            // to be selected before syncing.
            setQbFormat(detectedQbFormat);
            setTeFormat(detectedTeFormat);
          });
      })
      .catch(() => {});
  }, [user]);
  const [teams, setTeams] = useState<MockLeagueSize>(12);
  const [qbFormat, setQbFormat] = useState<MockQBFormat>("SUPERFLEX");
  const [teFormat, setTeFormat] = useState<MockTEFormat>("STANDARD");

  // Keep a fresh mock aligned with the same site-wide format preference as
  // rankings, profiles, comparison and analytics. A synced league is still
  // allowed to override this later because matching the user's actual room is
  // more important than a generic preference.
  useEffect(() => {
    if (syncedNeeds || stepRef.current !== "setup") return;
    const preferred = getGlobalFormat();
    setQbFormat(preferred === "SUPERFLEX" || preferred === "SUPERFLEX_TEP" ? "SUPERFLEX" : "1QB");
    setTeFormat(preferred === "1QB_TEP" || preferred === "SUPERFLEX_TEP" ? "TEP" : "STANDARD");
  }, [syncedNeeds]);

  const updateQbFormat = (next: MockQBFormat) => {
    setQbFormat(next);
    reportFormatUsed(next === "SUPERFLEX" ? (teFormat === "TEP" ? "SUPERFLEX_TEP" : "SUPERFLEX") : (teFormat === "TEP" ? "1QB_TEP" : "1QB"));
  };

  const updateTeFormat = (next: MockTEFormat) => {
    setTeFormat(next);
    reportFormatUsed(qbFormat === "SUPERFLEX" ? (next === "TEP" ? "SUPERFLEX_TEP" : "SUPERFLEX") : (next === "TEP" ? "1QB_TEP" : "1QB"));
  };
  const [slot, setSlot] = useState(1);
  const [engine, setEngine] = useState<MockEngine>("DD");
  const [pickTimer, setPickTimer] = useState<MockPickTimer>("UNTIMED");
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [picks, setPicks] = useState<MockPick[]>([]);
  const [availableIds, setAvailableIds] = useState<Set<string>>(
    () => new Set(initialProspects.map((p) => p.id))
  );
  // Keep synchronous mirrors of the draft state so delayed computer/timer
  // callbacks cannot act on a stale render after a pick, reset, or completion.
  // This is intentionally scoped to the draft engine; it does not change
  // ranking, scoring, or draft-selection logic.
  const picksRef = useRef<MockPick[]>([]);
  const availableIdsRef = useRef<Set<string>>(new Set(initialProspects.map((p) => p.id)));
  const stepRef = useRef<"setup" | "draft" | "results">("setup");
  const draftSessionRef = useRef(0);

  useEffect(() => {
    picksRef.current = picks;
    availableIdsRef.current = availableIds;
    stepRef.current = step;
  }, [picks, availableIds, step]);
  // A canonical route refresh updates initialProspects in place. Preserve the
  // draft's picked IDs, but rebuild availability from the newest class so
  // score changes and newly added/removed prospects cannot leave a static
  // board behind during a long mock session.
  useEffect(() => {
    const liveIds = new Set(initialProspects.map((p) => p.id));
    const pickedIds = new Set(picks.map((pick) => pick.playerId));
    const next = new Set<string>();
    for (const id of liveIds) {
      if (!pickedIds.has(id)) next.add(id);
    }
    setAvailableIds(next);
  }, [initialProspects, picks]);
  const [existingPickIndex, setExistingPickIndex] = useState(0);
  const [existingPlayerSearch, setExistingPlayerSearch] = useState("");
  const [search, setSearch] = useState("");
  const [positionFilter, setPositionFilter] = useState<"ALL" | "QB" | "RB" | "WR" | "TE" | "SUGGESTED">("ALL");
  const [community, setCommunity] = useState<Map<string, CommunityPlayer>>(new Map());
  const [communitySource, setCommunitySource] = useState<string>("loading");
  const [computerThinking, setComputerThinking] = useState(false);
  const [expandedPick, setExpandedPick] = useState<number | null>(null);
  const [expandedPlayerId, setExpandedPlayerId] = useState<string | null>(null);
  const [mobilePlayerTab, setMobilePlayerTab] = useState<"available" | "queue" | "team">("available");
  // The available-player list uses one native horizontal scroller;
  // the identity column itself stays sticky rather than switching
  // layouts at a scroll threshold.
  // Search used to be a persistently-visible full-width bar taking
  // its own row above the filters, all the time — reported directly
  // as consuming too much space before the list itself starts.
  // Collapsed by default now; the icon in the tab row reveals it only
  // when actually needed.
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const closePlayerSearch = useCallback(() => {
    setSearch("");
    setSearchOpen(false);
    searchInputRef.current?.blur();
  }, []);

  useEffect(() => {
    if (!searchOpen) return;
    const frame = window.requestAnimationFrame(() => searchInputRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [searchOpen]);
  // A player's own ID is enough to identify them in the queue — order
  // in the array IS the queue order, so no separate priority field is
  // needed. Genuinely new: confirmed nothing like this existed
  // anywhere in the mock draft before this. Kept entirely local to
  // this draft session (not persisted/synced anywhere) since a queue
  // is inherently specific to one draft's context, not something that
  // should carry over or sync across different drafts.
  const [queueIds, setQueue] = useState<string[]>([]);
  // Desktop only: the subscore columns are off by default so the default
  // columns (score, hit rate, market) fit the panel without a hidden
  // sideways scroll. The choice is remembered per browser. Phones keep
  // every column (their rows are built to scroll).
  const [showMetricColumns, setShowMetricColumns] = useState(false);
  useEffect(() => {
    try { setShowMetricColumns(window.localStorage.getItem("dd-mock-show-metrics") === "1"); } catch { /* storage unavailable */ }
  }, []);
  const toggleMetricColumns = () => {
    setShowMetricColumns((prev) => {
      const next = !prev;
      try { window.localStorage.setItem("dd-mock-show-metrics", next ? "1" : "0"); } catch { /* storage unavailable */ }
      return next;
    });
  };
  const [queueNotice, setQueueNotice] = useState("");
  const toggleQueued = useCallback((playerId: string) => {
    setQueueNotice("");
    setQueue((prev) => (prev.includes(playerId) ? prev.filter((id) => id !== playerId) : [...prev, playerId]));
  }, []);
  const [mobilePlayersExpanded, setMobilePlayersExpanded] = useState(false);
  const mobileSheetTouchStart = useRef<number | null>(null);
  const draftBoardScrollRef = useRef<HTMLDivElement | null>(null);
  const lastSnappedUserRoundRef = useRef<number | null>(null);

  // "Draft again" from a saved draft links here with its settings in the URL
  // (?class=2027&teams=12&qb=SUPERFLEX&te=STANDARD&slot=1&engine=DD&timer=UNTIMED).
  // Applied once, only on the setup screen, so it never interrupts a draft in progress.
  const urlSettingsApplied = useRef(false);
  useEffect(() => {
    if (!checkpointReady || urlSettingsApplied.current) return;
    urlSettingsApplied.current = true;
    const q = new URLSearchParams(window.location.search);
    if (!q.has("teams") && !q.has("slot")) return;
    // A finished draft left on this device is already saved to history, so it's
    // safe to clear it for the new one. A draft still in progress is never touched.
    if (stepRef.current === "results") {
      picksRef.current = [];
      void resetDraft();
    } else if (stepRef.current !== "setup" || picksRef.current.length) return;
    const cls = q.get("class");
    if (cls && classProspectsByYear[cls]) setClassYear(cls);
    const t = Number(q.get("teams"));
    if ([8, 10, 12, 14, 16].includes(t)) setTeams(t as MockLeagueSize);
    const qb = q.get("qb");
    if (qb === "1QB" || qb === "SUPERFLEX") setQbFormat(qb);
    const te = q.get("te");
    if (te === "STANDARD" || te === "TEP") setTeFormat(te);
    const sl = Number(q.get("slot"));
    if (Number.isInteger(sl) && sl >= 1 && sl <= (([8, 10, 12, 14, 16].includes(t) ? t : 16))) setSlot(sl);
    const en = q.get("engine");
    if (en === "DD" || en === "COMMUNITY" || en === "BLEND") setEngine(en);
    const tm = q.get("timer");
    if (tm === "UNTIMED") setPickTimer("UNTIMED");
    else if ([15, 30, 45, 60, 120, 300].includes(Number(tm))) setPickTimer(Number(tm) as MockPickTimer);
    window.history.replaceState(window.history.state, "", window.location.pathname);
    // Mount-time, once checkpoint restore has settled.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkpointReady]);

  const settings: MockSettings = useMemo(
    () => ({ teams, qbFormat, teFormat, slot, engine, pickTimer }),
    [teams, qbFormat, teFormat, slot, engine, pickTimer]
  );

  useEffect(() => {
    try {
      const raw = localStorage.getItem("dd-mock-checkpoint-v1");
      if (raw) {
        const saved = JSON.parse(raw);
        if (!validDraftCheckpoint(saved) || saved.version !== 1 || !classProspectsByYear[saved.classYear] || !Array.isArray(saved.prospects) || !Array.isArray(saved.picks) || !saved.settings || ![8,10,12,14,16].includes(saved.settings.teams) || saved.picks.length > saved.settings.teams * 4) throw new Error("Invalid checkpoint");
        const ids = new Set(saved.prospects.map((p: Prospect) => p.id));
        if (new Set(saved.picks.map((p: MockPick) => p.playerId)).size !== saved.picks.length || saved.picks.some((p: MockPick, i: number) => p.overall !== i + 1 || !ids.has(p.playerId))) throw new Error("Invalid picks");
        setClassYear(saved.classYear); if (saved.step !== "setup" || saved.picks.length) setSessionProspects(saved.prospects);
        setTeams(saved.settings.teams); setQbFormat(saved.settings.qbFormat); setTeFormat(saved.settings.teFormat);
        setSlot(saved.settings.slot); setEngine(saved.settings.engine); setPickTimer(saved.settings.pickTimer);
        setPicks(saved.picks); picksRef.current = saved.picks;
        setQueue(Array.isArray(saved.queue) ? saved.queue.filter((id: string) => ids.has(id)) : []);
        setMode(saved.mode === "existing" ? "existing" : "new"); setExistingPickIndex(saved.existingPickIndex ?? 0);
        setRealOrderPicks(saved.realOrderPicks ?? null); setSyncedNeeds(saved.syncedNeeds ?? null); setUseSyncedNeedsForDraft(!!saved.useSyncedNeedsForDraft);
        // A draft whose every pick is already made is complete whichever step
        // the checkpoint was written in: restore it as a read-only result,
        // never as an active or paused draft.
        const restoredComplete = isDraftComplete(saved.picks.length, saved.prospects.length, saved.settings.teams);
        const restoredStep = restoredComplete ? "results" : saved.step === "results" ? "results" : saved.step === "setup" ? "setup" : "draft";
        stepRef.current = restoredStep; setStep(restoredStep); setPaused(restoredStep === "draft");
        setDraftId(typeof saved.id === "string" ? saved.id : crypto.randomUUID());
        setRecoveryNotice(restoredStep === "draft" ? "Draft restored and paused. Resume when ready." : restoredComplete ? "" : "Your previous draft has been restored.");
      } else setDraftId(crypto.randomUUID());
    } catch { setRecoveryNotice("The previous draft could not be restored. Start a new draft below."); setDraftId(crypto.randomUUID()); }
    setCheckpointReady(true);
    // Restore only on entry; sheet refreshes must not replace a running session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!checkpointReady || mode === null) return;
    if (!sessionProspects && (step !== "setup" || picks.length > 0)) setSessionProspects(initialProspects);
    try {
      localStorage.setItem("dd-mock-checkpoint-v1", JSON.stringify({ version: 1, id: draftId, classYear, settings, picks, queue: queueIds, mode, step, existingPickIndex, realOrderPicks, syncedNeeds, useSyncedNeedsForDraft, prospects: sessionProspects ?? initialProspects }));
    } catch { setRecoveryNotice("Browser storage is unavailable. Keep this tab open until your draft is saved to your account."); }
  }, [checkpointReady, mode, draftId, classYear, settings, picks, queueIds, step, existingPickIndex, realOrderPicks, syncedNeeds, useSyncedNeedsForDraft, initialProspects, sessionProspects]);

  // The queue everything reads: only players still on the board. Drafted
  // players drop out here immediately (badge, list and queued markers all
  // derive from this), and the raw id list is pruned below.
  const queue = useMemo(() => availableQueue(queueIds, availableIds), [queueIds, availableIds]);
  useEffect(() => {
    if (queue.length === queueIds.length) return;
    const gone = queueIds.filter((id) => !availableIds.has(id));
    setQueue(queue);
    const names = gone.map((id) => sessionProspects?.find((p) => p.id === id)?.name ?? initialProspects.find((p) => p.id === id)?.name).filter(Boolean);
    if (names.length > 0) setQueueNotice(`${names.join(", ")} ${names.length > 1 ? "were" : "was"} drafted and removed from your queue.`);
  }, [queue, queueIds, availableIds, sessionProspects, initialProspects]);
  useEffect(() => {
    if (!queueNotice) return;
    const t = window.setTimeout(() => setQueueNotice(""), 5000);
    return () => window.clearTimeout(t);
  }, [queueNotice]);

  const ddRankMap = useMemo(() => {
    const format: LeagueFormat = qbFormat === "SUPERFLEX"
      ? (teFormat === "TEP" ? "SUPERFLEX_TEP" : "SUPERFLEX")
      : (teFormat === "TEP" ? "1QB_TEP" : "1QB");
    return buildRanksWithinCollection(initialProspects, format);
  }, [initialProspects, qbFormat, teFormat]);

  const computerPickInFlight = useRef(false);
  const computerTimerRef = useRef<number | null>(null);
  const pickTimerIntervalRef = useRef<number | null>(null);
  const autoPickInFlight = useRef(false);
  const latestAvailableRef = useRef<Prospect[]>([]);
  const latestCommunityRef = useRef<Map<string, CommunityPlayer>>(new Map());
  const latestSettingsRef = useRef<MockSettings>(settings);

  const sortedProspects = useMemo(() => {
    return [...initialProspects].sort((a, b) => {
      const ar = ddRankMap.get(a.id) ?? 9999;
      const br = ddRankMap.get(b.id) ?? 9999;
      if (ar !== br) return ar - br;
      return (getScoreForFormat(b, qbFormat, teFormat) ?? -1) - (getScoreForFormat(a, qbFormat, teFormat) ?? -1);
    });
  }, [initialProspects, qbFormat, teFormat, ddRankMap]);

  const prospectById = useMemo(() => new Map(initialProspects.map((p) => [p.id, p])), [initialProspects]);
  // Historical tier rates keyed by score stage, position and tier,
  // matching the league format selected for this mock draft.
  const currentFormatKey: LeagueFormat = qbFormat === "SUPERFLEX"
    ? (teFormat === "TEP" ? "SUPERFLEX_TEP" : "SUPERFLEX")
    : (teFormat === "TEP" ? "1QB_TEP" : "1QB");
  const positionTierHitRates = useMemo(() => {
    const rows = tierHitRatesByFormat[currentFormatKey] ?? {};
    const entries = Object.entries(rows).filter(
      (entry): entry is [string, number] => entry[1] !== null
    );
    return new Map(entries);
  }, [tierHitRatesByFormat, currentFormatKey]);
  const available = useMemo(
    () => sortedProspects.filter((p) => availableIds.has(p.id)),
    [sortedProspects, availableIds]
  );


  const currentOverall = picks.length + 1;
  const currentSlot = ((currentOverall - 1) % teams) + 1;
  const currentRound = Math.floor((currentOverall - 1) / teams) + 1;
  // See deriveIsUserTurn/deriveManualEntryLimit in lib/mockDraft.ts —
  // extracted there specifically so this logic (which has already
  // had one real shipped bug) is unit-testable in isolation.
  // deriveIsUserTurn only checks whether currentOverall falls within
  // the user's fixed set of pick numbers — it has no way to know the
  // draft actually ended, since userPickNumbers is computed once for
  // the full configured length and isn't re-adjusted if the draft
  // terminated earlier (e.g. the player pool ran out before every
  // configured round finished). Reported directly, with a screenshot:
  // viewing the board after completion still showed "On the clock /
  // Your pick: 5.01" with live Pick buttons, because pick 49 (5.01)
  // still happened to fall inside the user's pre-computed set even
  // though draftComplete was already true. This was a real,
  // pre-existing gap — previously unreachable because the results
  // screen short-circuited before this code path could ever render;
  // the "view board after completion" feature simply exposed it.
  // Fixing it here, not by patching each "on the clock" display
  // individually, means every downstream usage (both the mobile and
  // desktop headers, and canPick) inherits the correct behavior from
  // one place instead of needing the same fix applied N times.
  //
  // MAX_ROUNDS and draftComplete moved above isUserTurn — they were
  // previously declared below it, which would have made referencing
  // draftComplete here a genuine runtime ReferenceError (a `const`
  // accessed before its own declaration, JavaScript's temporal dead
  // zone). Caught and fixed before this ever shipped.
  const MAX_ROUNDS = MOCK_MAX_ROUNDS;
  const draftComplete = currentOverall > Math.min(initialProspects.length, teams * MAX_ROUNDS);
  useEffect(() => {
    if (!draftComplete) return;
    setPaused(false);
    setRecoveryNotice((n) => (/paused|restored/i.test(n) ? "" : n));
  }, [draftComplete]);

  const isUserTurn = !draftComplete && deriveIsUserTurn(currentOverall, currentSlot, slot, userPickNumbers);
  // Keep the turn state synchronously available to click handlers. React state
  // does not rerender between rapid clicks, so relying only on the rendered
  // `isUserTurn` value would allow a user to fire multiple picks before the
  // first state update is reflected in the UI.
  const isUserTurnRef = useRef(isUserTurn);
  isUserTurnRef.current = isUserTurn;
  const manualEntryLimit = deriveManualEntryLimit(userPickNumbers, slot);
  const maxPicks = Math.min(initialProspects.length, teams * MAX_ROUNDS);

  useEffect(() => {
    if (step === "draft" && !draftComplete && isUserTurn) playOnClockSound();
  }, [step, draftComplete, isUserTurn]);

  useEffect(() => {
    latestAvailableRef.current = available;
    latestCommunityRef.current = community;
    latestSettingsRef.current = settings;
  }, [available, community, settings]);

  // When the user reaches the clock for a new round, bring their team column
  // into view automatically. The board remains freely horizontally scrollable
  // after this initial snap.
  useEffect(() => {
    if (step !== "draft" || !isUserTurn || lastSnappedUserRoundRef.current === currentRound) return;
    const board = draftBoardScrollRef.current;
    if (!board) return;

    const snapToUserColumn = () => {
      const columnWidth = board.scrollWidth / teams;
      const desired = ((slot - 0.5) * columnWidth) - (board.clientWidth / 2);
      const maxScroll = Math.max(0, board.scrollWidth - board.clientWidth);
      board.scrollTo({ left: Math.max(0, Math.min(desired, maxScroll)), behavior: "smooth" });
      lastSnappedUserRoundRef.current = currentRound;
    };

    requestAnimationFrame(snapToUserColumn);
  }, [step, isUserTurn, currentRound, slot, teams]);

  // Which team columns are on screen, for the desktop board header
  // ("Teams 1–5 of 12"). Phones keep the "swipe" hint.
  const [visibleTeams, setVisibleTeams] = useState<[number, number]>([1, teams]);
  useEffect(() => {
    if (step !== "draft") return;
    const board = draftBoardScrollRef.current;
    if (!board) return;
    const update = () => {
      const columnWidth = board.scrollWidth / teams;
      if (!columnWidth) return;
      const first = Math.min(teams, Math.floor(board.scrollLeft / columnWidth + 0.5) + 1);
      const last = Math.max(first, Math.min(teams, Math.floor((board.scrollLeft + board.clientWidth) / columnWidth + 0.5)));
      setVisibleTeams((prev) => (prev[0] === first && prev[1] === last ? prev : [first, last]));
    };
    update();
    board.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      board.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [step, teams]);
  const scrollBoardBy = (direction: 1 | -1) => {
    const board = draftBoardScrollRef.current;
    if (board) board.scrollBy({ left: direction * board.clientWidth * 0.8, behavior: "smooth" });
  };

  useEffect(() => {
    if (step === "draft") {
      document.documentElement.classList.add("mock-draft-active");
      document.body.classList.add("mock-draft-active");
    } else {
      document.documentElement.classList.remove("mock-draft-active");
      document.body.classList.remove("mock-draft-active");
    }
    return () => {
      document.documentElement.classList.remove("mock-draft-active");
      document.body.classList.remove("mock-draft-active");
    };
  }, [step]);

  // Selecting a class in setup resets the pool of available players to
  // match it. This never fires mid-draft, since classYear can't change
  // once step leaves "setup".
  useEffect(() => {
    if (step === "setup") setAvailableIds(new Set(initialProspects.map((p) => p.id)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classYear]);

  // Community Rankings has no source for future/devy classes, and the
  // engine is forced to "DD" for them below — skip the fetch entirely.
  useEffect(() => {
    if (isPreDraftClass && engine !== "DD") setEngine("DD");
  }, [isPreDraftClass, engine]);

  useEffect(() => {
    if (step !== "draft" || isPreDraftClass) return;
    let cancelled = false;
    setCommunitySource("loading");
    fetch(`/api/mock-draft/community?class=${encodeURIComponent(classYear)}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        const formatKey = getCommunityFormatKey(qbFormat, teFormat);
        const selected = data.rankings?.[formatKey]?.players ?? {};

        const exact = new Map<string, CommunityPlayer>();
        const loose = new Map<string, CommunityPlayer>();
        for (const [name, value] of Object.entries(selected) as Array<[string, CommunityPlayer]>) {
          const normalized = normalizePlayerName(name);
          exact.set(normalized, value);
          const looseKey = communityLookupKey(name);
          if (looseKey) loose.set(looseKey, value);
        }

        // Scope the community board to the active rookie class, then rank the
        // matched players from #1. This keeps the Community Rank shown in the
        // mock specific to the selected class instead of FantasyCalc's full
        // dynasty player pool. TEP is applied as a percentile bump to the
        // class-scoped board before re-ranking.
        const matched = initialProspects
          .map((prospect) => {
            const normalized = normalizePlayerName(prospect.name);
            const looseKey = communityLookupKey(prospect.name);
            const value = exact.get(normalized) ?? loose.get(looseKey);
            return value ? { prospect, normalized, value } : null;
          })
          .filter((row): row is { prospect: Prospect; normalized: string; value: CommunityPlayer } => !!row)
          .sort((a, b) => (a.value.sourceRank ?? a.value.rank ?? 999999) - (b.value.sourceRank ?? b.value.rank ?? 999999));

        const classTotal = matched.length;
        const teAdjusted = matched
          .map((row, index) => {
            const basePct = classTotal <= 1 ? 100 : ((classTotal - index) / classTotal) * 100;
            const pct = teFormat === "TEP" && row.prospect.position === "TE"
              ? Math.min(100, basePct + 3)
              : basePct;
            return { ...row, pct };
          })
          .sort((a, b) => {
            if (teFormat === "TEP" && b.pct !== a.pct) return b.pct - a.pct;
            return (a.value.sourceRank ?? a.value.rank ?? 999999) - (b.value.sourceRank ?? b.value.rank ?? 999999);
          });

        const map = new Map<string, CommunityPlayer>();
        teAdjusted.forEach((row, index) => {
          const base = row.value;
          const tier = row.pct >= 95 ? 1
            : row.pct >= 85 ? 2
            : row.pct >= 75 ? 3
            : row.pct >= 62.5 ? 4
            : row.pct >= 50 ? 5
            : row.pct >= 37.5 ? 6
            : row.pct >= 25 ? 7
            : 8;
          map.set(row.normalized, { ...base, rank: index + 1, tier, eligibleYear: classYear });
        });
        setCommunity(map);
        setCommunitySource(data.source === "fantasycalc" && map.size > 0 ? "fantasycalc" : "unavailable");
      })
      .catch(() => {
        if (!cancelled) setCommunitySource("unavailable");
      });
    return () => {
      cancelled = true;
    };
  }, [classYear, initialProspects, qbFormat, teFormat, step, isPreDraftClass]);

  const [confirm, confirmDialog] = useConfirmDialog();
  const resetDraft = useCallback(async () => {
    if (picksRef.current.length) {
      const ok = await confirm({
        title: "Start a new draft?",
        body: "This clears the draft in progress on this device. Drafts saved to your account stay in your history.",
        confirmLabel: "Start new draft",
      });
      if (!ok) return;
    }
    try { localStorage.removeItem("dd-mock-checkpoint-v1"); } catch {}
    setSessionProspects(null); setDraftId(crypto.randomUUID()); setRecoveryNotice("");
    draftSessionRef.current += 1;
    picksRef.current = [];
    availableIdsRef.current = new Set(initialProspects.map((p) => p.id));
    stepRef.current = "setup";
    setStep("setup");
    setMode(null);
    setPicks([]);
    setAvailableIds(new Set(initialProspects.map((p) => p.id)));
    setExistingPickIndex(0);
    setExistingPlayerSearch("");
    setSearch("");
    setPositionFilter("ALL");
    setComputerThinking(false);
    setExpandedPick(null);
    setExpandedPlayerId(null);
    setMobilePlayerTab("available");
    setMobilePlayersExpanded(false);
    setPaused(false);
    setViewingBoardAfterComplete(false);
    setQueue([]);
    if (computerTimerRef.current !== null) {
      window.clearTimeout(computerTimerRef.current);
      computerTimerRef.current = null;
    }
    computerPickInFlight.current = false;
    if (pickTimerIntervalRef.current !== null) {
      window.clearInterval(pickTimerIntervalRef.current);
      pickTimerIntervalRef.current = null;
    }
    autoPickInFlight.current = false;
    setRemainingSeconds(null);
  }, [initialProspects, confirm]);

  const makePick = useCallback(
    (player: Prospect, userPick: boolean) => {
      // Delayed callbacks can outlive the render that scheduled them.
      // Validate against synchronous refs first so a timer that fires during
      // a reset/completion can never mutate a new draft session.
      if (stepRef.current !== "draft") return;
      // A user Pick is only valid while the current draft slot belongs to
      // the user. This must be checked synchronously because rapid clicks
      // can arrive before React has committed the next render.
      if (userPick && !isUserTurnRef.current) return;

      const currentPicks = picksRef.current;
      const currentOverallNow = currentPicks.length + 1;
      if (currentOverallNow > maxPicks || !availableIdsRef.current.has(player.id)) return;

      const currentSlotNow = ((currentOverallNow - 1) % teams) + 1;
      const currentRoundNow = Math.floor((currentOverallNow - 1) / teams) + 1;
      const pick: MockPick = {
        overall: currentOverallNow,
        round: currentRoundNow,
        slot: currentSlotNow,
        playerId: player.id,
        userPick,
      };

      const nextPicks = [...currentPicks, pick];
      const nextAvailableIds = new Set(availableIdsRef.current);
      nextAvailableIds.delete(player.id);
      picksRef.current = nextPicks;
      availableIdsRef.current = nextAvailableIds;

      // Advance the synchronous turn guard immediately. This closes the
      // same-render double-click window even before React processes setPicks.
      if (userPick) {
        const nextOverall = currentOverallNow + 1;
        const nextSlot = ((nextOverall - 1) % teams) + 1;
        const nextIsUserTurn = nextOverall <= maxPicks && deriveIsUserTurn(
          nextOverall,
          nextSlot,
          slot,
          userPickNumbers
        );
        isUserTurnRef.current = nextIsUserTurn;
      }

      setPicks(nextPicks);
      setAvailableIds(nextAvailableIds);
      // A queued player who gets drafted by anyone else — not just the
      // user — needs to come out of the queue too; setQueue is a
      // stable state setter (React guarantees this), so it doesn't
      // need to be in the dependency array below.
      setQueue((prev) => prev.filter((id) => id !== player.id));
      playPickSound();
    },
    [maxPicks, slot, teams, userPickNumbers]
  );

  useEffect(() => {
    const communityReady = engine === "DD" || community.size > 0 || communitySource === "unavailable";
    const needsComputer =
      step === "draft" &&
      !draftComplete &&
      !isUserTurn &&
      !paused &&
      available.length > 0 &&
      communityReady &&
      // The slot-based "still replaying history" gate only makes
      // sense under the simple single-slot model — with real pick
      // order active, isUserTurn above already correctly reflects
      // actual (possibly non-contiguous) ownership, so this gate is
      // simply bypassed rather than needing an equivalent threshold
      // for a pattern that might not have one.
      !(mode === "existing" && !userPickNumbers && existingPickIndex < slot - 1);

    if (!needsComputer) {
      // Cancel a pending computer pick cleanly if we paused (or the turn/step
      // changed) mid-timer, so a stale pick can't fire later and the effect
      // can restart fresh once conditions are met again.
      if (computerTimerRef.current !== null) {
        window.clearTimeout(computerTimerRef.current);
        computerTimerRef.current = null;
        computerPickInFlight.current = false;
        setComputerThinking(false);
      }
      return;
    }

    if (computerPickInFlight.current || computerTimerRef.current !== null) return;

    computerPickInFlight.current = true;
    setComputerThinking(true);
    const session = draftSessionRef.current;

    computerTimerRef.current = window.setTimeout(() => {
      computerTimerRef.current = null;
      if (session !== draftSessionRef.current || stepRef.current !== "draft") {
        computerPickInFlight.current = false;
        setComputerThinking(false);
        return;
      }
      try {
        const availableNow = latestAvailableRef.current;
        if (!availableNow.length) return;
        const choice = weightedRandomPick(
          availableNow,
          latestSettingsRef.current,
          latestCommunityRef.current,
          currentOverall,
          ddRankMap
        );
        makePick(choice, false);
      } catch {
        // Keep the draft alive even if a remote ranking snapshot is malformed.
        const fallback = latestAvailableRef.current[0];
        if (fallback) makePick(fallback, false);
      } finally {
        computerPickInFlight.current = false;
        setComputerThinking(false);
      }
    }, 650);

    return () => {
      if (computerTimerRef.current !== null) {
        window.clearTimeout(computerTimerRef.current);
        computerTimerRef.current = null;
        computerPickInFlight.current = false;
      }
    };
  }, [available.length, community.size, communitySource, currentOverall, ddRankMap, draftComplete, engine, existingPickIndex, isUserTurn, makePick, mode, paused, slot, step, userPickNumbers]);

  // Resets the countdown value only when a genuinely new user turn begins —
  // NOT when pausing/resuming, so a pause can't secretly refill the clock.
  useEffect(() => {
    autoPickInFlight.current = false;
    if (step !== "draft" || draftComplete || !isUserTurn || pickTimer === "UNTIMED") {
      setRemainingSeconds(null);
      return;
    }
    setRemainingSeconds(pickTimer);
  }, [step, isUserTurn, currentOverall, pickTimer, draftComplete]);

  // Starts/stops the actual ticking interval. Pausing stops it in place —
  // resuming continues counting down from wherever it left off, rather
  // than restarting the clock. The computer's own picks are unaffected by
  // this — they're paced by the fixed short delay in the effect above,
  // "as quick as it can".
  useEffect(() => {
    if (pickTimerIntervalRef.current !== null) {
      window.clearInterval(pickTimerIntervalRef.current);
      pickTimerIntervalRef.current = null;
    }

    if (step !== "draft" || draftComplete || !isUserTurn || pickTimer === "UNTIMED" || paused) {
      return;
    }

    const session = draftSessionRef.current;
    pickTimerIntervalRef.current = window.setInterval(() => {
      if (session !== draftSessionRef.current || stepRef.current !== "draft") {
        if (pickTimerIntervalRef.current !== null) {
          window.clearInterval(pickTimerIntervalRef.current);
          pickTimerIntervalRef.current = null;
        }
        return;
      }
      setRemainingSeconds((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          if (pickTimerIntervalRef.current !== null) {
            window.clearInterval(pickTimerIntervalRef.current);
            pickTimerIntervalRef.current = null;
          }
          if (!autoPickInFlight.current) {
            autoPickInFlight.current = true;
            // Highest-ranked remaining player by DD Score — available is
            // already sorted by DD rank, so the first entry is the pick.
            const best = latestAvailableRef.current[0];
            if (best) makePick(best, true);
          }
          return 0;
        }
        const next = prev - 1;
        if (next <= 10) playTickSound();
        return next;
      });
    }, 1000);

    return () => {
      if (pickTimerIntervalRef.current !== null) {
        window.clearInterval(pickTimerIntervalRef.current);
        pickTimerIntervalRef.current = null;
      }
    };
  }, [step, isUserTurn, pickTimer, draftComplete, paused, makePick]);

  useEffect(() => {
    return () => {
      if (pickTimerIntervalRef.current !== null) {
        window.clearInterval(pickTimerIntervalRef.current);
        pickTimerIntervalRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      if (computerTimerRef.current !== null) {
        window.clearTimeout(computerTimerRef.current);
        computerTimerRef.current = null;
      }
      computerPickInFlight.current = false;
    };
  }, []);

  useEffect(() => {
    if (step === "draft" && picks.length >= maxPicks) setStep("results");
  }, [maxPicks, picks.length, step]);

  // Positions the user has actually drafted so far this mock — used
  // by isPositionStillSuggested below to let the "Suggested" tab
  // evolve as the draft goes, instead of staying frozen at whatever
  // Team Sync said before the draft started.
  const userPositionCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const pick of picks) {
      if (!pick.userPick) continue;
      const player = prospectById.get(pick.playerId);
      if (player) counts[player.position] = (counts[player.position] ?? 0) + 1;
    }
    return counts;
  }, [picks, prospectById]);

  const filteredAvailable = useMemo(() => {
    const q = search.trim().toLowerCase();
    return available.filter((p) => {
      if (positionFilter === "SUGGESTED") {
        if (!activeSyncedNeeds) return false;
        // BPA mode: no position restriction at all — `available` is
        // already ranked, so this just shows the best players overall.
        if (!activeSyncedNeeds.bpaMode && !isPositionStillSuggested(p.position, activeSyncedNeeds, userPositionCounts)) {
          return false;
        }
      } else if (positionFilter !== "ALL" && p.position !== positionFilter) {
        return false;
      }
      if (!q) return true;
      return playerMatches(p, q);
    });
  }, [available, positionFilter, search, activeSyncedNeeds, userPositionCounts]);

  const existingCandidates = useMemo(() => {
    const q = existingPlayerSearch.trim().toLowerCase();
    return sortedProspects.filter((p) => !picks.some((pick) => pick.playerId === p.id) && (!q || playerMatches(p, q, []))).slice(0, 12);
  }, [existingPlayerSearch, picks, sortedProspects]);

  const selectNewDraft = () => setMode("new");
  const selectExistingDraft = () => setMode("existing");

  const startSelectedDraft = () => {
    // "Start New Draft" is the default, so one tap starts a draft; picking
    // "Continue Existing Draft" is still an explicit choice.
    if (!mode) setMode("new");
    draftSessionRef.current += 1;
    picksRef.current = [];
    availableIdsRef.current = new Set(initialProspects.map((p) => p.id));
    stepRef.current = "draft";
    track("mock_draft_started", "/mock-draft");
    setPicks([]);
    setAvailableIds(new Set(initialProspects.map((p) => p.id)));
    setExistingPickIndex(0);
    setExistingPlayerSearch("");
    setSearch("");
    setExpandedPick(null);
    setExpandedPlayerId(null);
    setMobilePlayerTab("available");
    setMobilePlayersExpanded(false);
    setComputerThinking(false);
    computerPickInFlight.current = false;
    setPaused(false);
    setStep("draft");
  };

  const enterExistingPick = (player: Prospect) => {
    if (existingPickIndex >= maxPicks || !availableIds.has(player.id)) return;
    const overall = existingPickIndex + 1;
    const round = Math.floor(existingPickIndex / teams) + 1;
    const pickSlot = (existingPickIndex % teams) + 1;
    setPicks((prev) => [...prev, { overall, round, slot: pickSlot, playerId: player.id, userPick: deriveIsUserTurn(overall, pickSlot, slot, userPickNumbers) }]);
    setAvailableIds((prev) => {
      const next = new Set(prev);
      next.delete(player.id);
      return next;
    });
    setExistingPickIndex((v) => v + 1);
    setExistingPlayerSearch("");
  };

  const startFromExisting = () => {
    setStep("draft");
  };

  const runRemainingExisting = () => {
    setMode("existing");
    setStep("draft");
    // The existing-pick entry UI is intentionally followed by the same live
    // draft board. From the user's next pick onward, the normal engine takes over.
  };

  // Filters on the flag recorded when each pick was made, not on
  // p.slot === slot. The slot comparison assumed "I pick from the same
  // slot every round", which is wrong for a synced league: someone who
  // owns only 1.06 was shown the players taken at 1.01/2.01/3.01/4.01
  // instead of their own pick. deriveIsUserTurn (the single source of
  // truth for whose turn it is, and what sets this flag) already
  // accounts for real, traded pick ownership.
  const userPicks = picks.filter((p) => p.userPick).map((p) => prospectById.get(p.playerId)).filter(Boolean) as Prospect[];

  const gradeRows = useMemo(() => {
    const rows: Array<{ pick: MockPick; player: Prospect; grade: string; valueGain: number; scoreGap: number; tierGap: number }> = [];
    // Same reasoning as userPicks above — the grade has to be built
    // from the picks actually owned, not from one repeated slot.
    for (const pick of picks.filter((p) => p.userPick)) {
      const player = prospectById.get(pick.playerId);
      if (!player) continue;
      const expectedPlayer = sortedProspects[pick.overall - 1];
      const expectedScore = expectedPlayer
        ? getScoreForFormat(expectedPlayer, settings.qbFormat, settings.teFormat)
        : undefined;
      const result = getPickGrade(player, expectedScore, settings);
      rows.push({ pick, player, ...result });
    }
    return rows;
  }, [picks, prospectById, settings, sortedProspects]);

  const overallGrade = useMemo(() => overallDraftGrade(gradeRows.map((row) => row.valueGain)), [gradeRows]);

  const ddValueCaptured = useMemo(() => computeDDValueCaptured(
    gradeRows, initialProspects, picks, qbFormat, teFormat
  ), [gradeRows, initialProspects, picks, qbFormat, teFormat]);



  if (!initialProspects.length) {
    return (
      <div className="border border-border bg-surface p-8 text-center">
        <p className="font-headline text-sm uppercase text-ink-tertiary">No class data</p>
        <p className="mt-2 text-sm text-ink-secondary">The {classYear} class is not currently available in the Dynasty Database data source.</p>
      </div>
    );
  }

  if (!checkpointReady) return <p className="p-6 text-sm text-ink-tertiary">Loading draft…</p>;

  if (step === "setup") {
    return (
      <section className="mock-draft-setup mx-auto w-full max-w-[1600px] px-4 pb-10 pt-6 sm:px-6 lg:px-8 lg:pb-10 lg:pt-10">
        {/* Mobile clearance is supplied by the section itself; the outer page
            wrapper's generic tab-bar padding is removed for this setup page
            so the document ends a controlled distance below the CTA instead
            of creating a large, scrollable blank tail. */}
        <div className="relative mb-5 overflow-hidden border-b border-border pb-5 sm:mb-7 sm:pb-6">
          <div className="relative flex items-end justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 font-headline text-sm uppercase text-accent"><span className="h-px w-7 bg-accent" /> Mock Draft Engine</div>
              {/* The route's real <h1> — this whole page is a
                  single client component with no server-rendered
                  SectionIntro (unlike most other routes), and this
                  screen is what a fresh visitor actually sees first,
                  so it's the correct element to carry it. */}
              <h1 className="mt-3 font-headline text-4xl uppercase leading-[.9] tracking-tight text-ink sm:text-6xl">Build your draft.</h1>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-ink-secondary">Set the room, choose the board, and test every decision against the same Dynasty Database grades you use everywhere else.</p>
            </div>
            <div className="hidden border border-border-strong bg-surface px-3 py-2 font-mono text-[11px] uppercase tracking-widest2 text-ink-tertiary sm:flex sm:items-center sm:gap-2">
              <span className="h-2 w-2 rounded-full bg-accent" /> {classYear} class
            </div>
          </div>
        </div>

        {!user ? (
          <div className="mb-5 flex flex-wrap items-center gap-2 rounded-xl border border-accent/30 bg-accent/5 px-4 py-3 text-xs text-ink-secondary sm:mb-6">
            <Link2 className="h-4 w-4 shrink-0 text-accent" />
            <span>
              <Link href="/login?redirect=/mock-draft" className="font-semibold text-accent hover:underline">Log in</Link>
              {" or "}
              <Link href="/signup?redirect=/mock-draft" className="font-semibold text-accent hover:underline">sign up</Link>
              {" to sync your Sleeper team to receive pick recommendations based on team needs."}
            </span>
          </div>
        ) : !syncedNeeds ? (
          <div className="mb-5 flex flex-wrap items-center gap-2 rounded-xl border border-border-strong bg-surface px-4 py-3 text-xs text-ink-secondary sm:mb-6">
            <Link2 className="h-4 w-4 shrink-0 text-ink-tertiary" />
            <span>
              <Link href="/team-sync" className="font-semibold text-accent hover:underline">Sync your Sleeper team</Link>
              {" to get picks flagged for your actual roster needs during this draft."}
            </span>
          </div>
        ) : (
          <div className="mb-5 flex flex-col gap-3 rounded-xl border border-accent/30 bg-accent/5 px-4 py-3 text-xs text-ink-secondary sm:mb-6">
            <div className="flex flex-wrap items-center gap-2">
              <Link2 className="h-4 w-4 shrink-0 text-accent" />
              <span>
                Synced with <span className="font-semibold text-ink">{syncedNeeds.teamName}</span>.{" "}
                {activeSyncedNeeds
                  ? activeSyncedNeeds.bpaMode
                    ? "your roster is solid everywhere, so picks will lean toward best player available."
                    : `picks at your needs (${activeSyncedNeeds.needs.filter((n) => n.needScore > 0).map((n) => n.position).join(", ")}) will be flagged during the draft, and update as you pick.`
                  : "team-needs suggestions are turned off for this draft."}
                {" "}QB format and TE premium below were set to match your league automatically.
              </span>
            </div>
            {/* Was two separate toggles for Team Sync's two effects
                (needs/Best Fit, and real pick order) — merged into
                one per direct feedback: either both are on, or both
                are off, never an ambiguous in-between state. */}
            <label className="flex cursor-pointer items-center gap-2.5 border-t border-accent/20 pt-3">
              <span className="relative inline-flex h-5 w-9 shrink-0 items-center">
                <input
                  type="checkbox"
                  checked={useSyncedNeedsForDraft}
                  onChange={(e) => setUseSyncedNeedsForDraft(e.target.checked)}
                  className="peer sr-only"
                />
                <span className="absolute inset-0 rounded-full bg-border-strong transition-colors peer-checked:bg-accent" />
                <span className="absolute left-0.5 h-4 w-4 rounded-full bg-void transition-transform peer-checked:translate-x-4" />
              </span>
              <span className="text-ink-secondary">
                <span className="font-semibold text-ink">Use {syncedNeeds.teamName} for this draft.</span> Need badges,
                Best Fit, and real pick order from {syncedNeeds.leagueName}.
                {realOrderLoading && " Loading…"}
                {useRealPickOrder && !realOrderLoading && realOrderPicks && (
                  <span className="text-riser"> Loaded: {teams} teams and {userPickNumbers?.size ?? 0} of your own picks.</span>
                )}
                {useRealPickOrder && !realOrderLoading && realOrderNotDetermined && (
                  <span className="text-gold-text">
                    {" "}Not available yet. The {classYear} class&apos;s draft order depends on your league&apos;s{" "}
                    {realOrderNotDetermined.leagueSeason} season, which {
                      realOrderNotDetermined.leagueStatus === "pre_draft" ? "hasn't started"
                        : realOrderNotDetermined.leagueStatus === "drafting" ? "is still drafting"
                        : realOrderNotDetermined.leagueStatus === "in_season" ? "is still in progress"
                        : "hasn't concluded"
                    } yet. Standard slot order will be used instead.
                  </span>
                )}
              </span>
            </label>
          </div>
        )}

        <div className="grid gap-5 lg:gap-6 lg:grid-cols-[1.05fr_.95fr]">
          <div className="rounded-xl border border-border bg-surface p-5 sm:p-6">
            <div className="flex items-center gap-2 text-[11px] font-semibold text-ink-tertiary">
              <span className="h-5 w-5 rounded-md border border-border-strong bg-surface-raised text-center leading-5 text-accent">1</span>
              League settings
            </div>
            <div className="mt-4 space-y-4 sm:mt-5 sm:space-y-5">
              {availableClassYears.length > 1 && (
                <Segment
                  label="Draft class"
                  options={availableClassYears}
                  value={classYear}
                  onChange={(v) => setClassYear(v)}
                  display={(v) => (v === defaultClassYear ? v : `${v} (devy)`)}
                />
              )}
              {useRealPickOrder && realOrderPicks ? (
                <div className="border border-accent/30 bg-accent/5 p-3">
                  <p className="text-[11px] font-semibold text-ink-tertiary">Teams</p>
                  <p className="mt-1.5 text-sm text-ink">{teams}, set by your real league</p>
                </div>
              ) : (
                <Segment label="Teams" options={[10, 12, 14]} value={teams} onChange={(v) => { setTeams(v as MockLeagueSize); setSlot(Math.min(slot, v as number)); }} />
              )}
              {useRealPickOrder && realOrderPicks ? (
                <div className="border border-accent/30 bg-accent/5 p-3">
                  <p className="text-[11px] font-semibold text-ink-tertiary">QB format</p>
                  <p className="mt-1.5 text-sm text-ink">{qbFormat === "SUPERFLEX" ? "Superflex" : "1 QB"}, set by your real league</p>
                </div>
              ) : (
                <Segment label="QB format" options={["1QB", "SUPERFLEX"]} value={qbFormat} onChange={(v) => updateQbFormat(v as MockQBFormat)} display={(v) => v === "SUPERFLEX" ? "Superflex" : "1 QB"} />
              )}
              {useRealPickOrder && realOrderPicks ? (
                <div className="border border-accent/30 bg-accent/5 p-3">
                  <p className="text-[11px] font-semibold text-ink-tertiary">TE premium</p>
                  <p className="mt-1.5 text-sm text-ink">{teFormat === "TEP" ? "TEP" : "Standard"}, set by your real league</p>
                </div>
              ) : (
                <Segment label="TE premium" options={["STANDARD", "TEP"]} value={teFormat} onChange={(v) => updateTeFormat(v as MockTEFormat)} display={(v) => v === "STANDARD" ? "Standard" : "TEP"} />
              )}
              {useRealPickOrder && realOrderPicks ? (
                <div className="border border-accent/30 bg-accent/5 p-3">
                  <p className="text-[11px] font-semibold text-ink-tertiary">Your picks</p>
                  <p className="mt-1.5 text-sm text-ink">
                    {userPickNumbers && userPickNumbers.size > 0
                      ? [...userPickNumbers].sort((a, b) => a - b).map((n) => formatPick(n, teams)).join(", ")
                      : "None found. You may not own any picks in this class."}
                  </p>
                </div>
              ) : (
                <div>
                  <label htmlFor="mock-draft-slot" className="mb-2 block text-[11px] font-semibold text-ink-tertiary">Your draft slot</label>
                  <div className="relative">
                  <select id="mock-draft-slot" value={slot} onChange={(e) => setSlot(Number(e.target.value))} className="h-11 w-full appearance-none rounded-lg border border-border-strong bg-surface pl-3 pr-9 text-base font-medium text-ink outline-none focus:border-accent focus:ring-2 focus:ring-accent/10 md:text-sm">
                    {Array.from({ length: teams }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n < 10 ? `1.0${n}` : `1.${n}`}</option>)}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-tertiary" />
                  </div>
                </div>
              )}
              <div>
                <label htmlFor="mock-pick-timer" className="mb-2 block text-[11px] font-semibold text-ink-tertiary">Pick timer</label>
                <div className="relative">
                <select
                  id="mock-pick-timer"
                  value={String(pickTimer)}
                  onChange={(e) => setPickTimer(parsePickTimer(e.target.value))}
                  className="h-11 w-full appearance-none rounded-lg border border-border-strong bg-surface pl-3 pr-9 text-base font-medium text-ink outline-none focus:border-accent focus:ring-2 focus:ring-accent/10 md:text-sm"
                >
                  <option value="UNTIMED">Untimed</option>
                  <option value="15">15 seconds</option>
                  <option value="30">30 seconds</option>
                  <option value="45">45 seconds</option>
                  <option value="60">1 minute</option>
                  <option value="120">2 minutes</option>
                  <option value="300">5 minutes</option>
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-tertiary" />
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-surface p-5 sm:p-6">
            <div className="flex items-center gap-2 text-[11px] font-semibold text-ink-tertiary">
              <span className="h-5 w-5 rounded-md border border-border-strong bg-surface-raised text-center leading-5 text-accent">2</span>
              Draft engine
            </div>
            <div className="mt-4 grid gap-2.5 sm:mt-5 sm:gap-3">
              <EngineCard active={engine === "DD"} onClick={() => setEngine("DD")} title="Dynasty Database" short="DD" description={isPreDraftClass ? "Our live rankings, scores, tiers, and draft engine. This class uses Pre-Draft Score until real draft data is available." : "Our live rankings, scores, tiers, and draft engine."} />
              <div>
                <div>
                  <EngineCard
                    unavailable={isPreDraftClass}
                    active={engine === "COMMUNITY"}
                    onClick={() => { if (!isPreDraftClass) setEngine("COMMUNITY"); }}
                    title="Community Rankings"
                    short="CR"
                    description={`FantasyCalc market rankings drive the computer picks (TEP formats use the site’s percentile TE adjustment).${isPreDraftClass ? ` Available once ${classYear} market rankings exist.` : ""}`}
                  />
                </div>
              </div>
              <div>
                <EngineCard
                  unavailable={isPreDraftClass}
                  active={engine === "BLEND"}
                  onClick={() => { if (!isPreDraftClass) setEngine("BLEND"); }}
                  title="Mixed (DD + Market)"
                  short="MIX"
                  description="Computer teams split between our board and FantasyCalc's market board, so the draft behaves like a room with both kinds of drafters."
                />
              </div>
            </div>
            <div className="mt-4 border-t border-border pt-4 sm:mt-5 sm:pt-5">
              <div className="flex items-center gap-2 text-[11px] font-semibold text-ink-tertiary"><span className="h-5 w-5 rounded-md border border-border-strong bg-surface-raised text-center leading-5 text-accent">3</span> Draft type</div>
              <div className="mt-3 grid gap-2.5 sm:gap-3">
                <DraftTypeCard active={(mode ?? "new") === "new"} onClick={selectNewDraft} title="Start New Draft" description="Start from scratch, choose your draft slot, and practice against the Mock Draft Engine using the site's live rankings." />
                <DraftTypeCard active={mode === "existing"} onClick={selectExistingDraft} title="Continue Existing Draft" description="Set the board to match how your real draft has unfolded, then take over from the exact spot you are in." />
              </div>
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-4 border-t border-border pt-6 sm:mt-7 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 text-xs text-ink-secondary">
            {["Linear rookie draft", `${teams} teams`, qbFormat === "SUPERFLEX" ? "Superflex" : "1 QB", ...(teFormat === "TEP" ? ["TEP"] : []), formatPickTimerLabel(pickTimer)].join(" · ")}
          </div>
          <Button onClick={startSelectedDraft} className="min-h-12 w-full text-white sm:w-auto">
            {mode === "existing" ? "Start Existing Draft" : "Start Draft"}<ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </section>
    );
  }

  if (step === "results" && !viewingBoardAfterComplete) {
    return (
      <>
      {confirmDialog}
      <ResultsScreen draftId={draftId}
        classYear={classYear}
        settings={settings}
        picks={picks}
        prospectById={prospectById}
        gradeRows={gradeRows}
        overallGrade={overallGrade}
        ddValueCaptured={ddValueCaptured}
        onReset={resetDraft}
        onViewBoard={() => setViewingBoardAfterComplete(true)}
      />
      </>
    );
  }

  // The draft board now matches the site's light theme throughout —
  // reversed from an earlier dark "draft room" treatment, which was
  // a deliberate choice at the time but ended up looking out of
  // place against the rest of the (otherwise entirely light) site.
  // The bespoke dark-navy board colors that used to live here were
  // replaced with the same theme tokens the rest of the site uses.
  return (
    <section className="mock-draft-shell fixed inset-x-0 bottom-0 top-[var(--nav-offset)] z-40 flex min-h-0 flex-col overflow-hidden bg-void sm:static sm:z-auto sm:block sm:min-h-0 sm:overflow-visible">
      {confirmDialog}
      {recoveryNotice && <p role="status" className="shrink-0 border-b border-border px-4 py-2 text-xs text-ink-secondary">{recoveryNotice} <button onClick={() => setRecoveryNotice("")} className="underline">Dismiss</button></p>}
      {queueNotice && <p role="status" className="shrink-0 border-b border-border bg-surface-raised px-4 py-1.5 text-xs text-ink-secondary">{queueNotice}</p>}
      {mode === "existing" && existingPickIndex < maxPicks && existingPickIndex < manualEntryLimit && (
        <div className="mb-4 border border-accent/30 bg-accent/5 p-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[11px] font-semibold text-accent">Continue Existing Draft</p>
              <h3 className="mt-1 text-lg font-semibold text-ink">Enter the picks that already happened</h3>
              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">Enter picks in order until the board reaches your slot. The board below stays in Dynasty Database order.</p>
            </div>
            <button onClick={() => setMode("new")} className="hidden border border-border-strong px-3 py-2 text-xs text-ink-secondary hover:text-ink sm:block">Switch to new draft</button>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_280px]">
            <div className="border border-border bg-surface p-3">
              <div className="flex items-center justify-between font-data text-[11px] text-ink-tertiary"><span className="font-tech uppercase tracking-widest2">Pick</span><span>{formatPick(existingPickIndex + 1, teams)}</span><span>{existingPickIndex + 1} of {manualEntryLimit}</span></div>
              <div className="mt-3 flex items-center gap-2 border border-border-strong bg-surface-raised px-3 py-2.5"><Search className="h-4 w-4 text-ink-tertiary" /><input value={existingPlayerSearch} onChange={(e) => setExistingPlayerSearch(e.target.value)} placeholder="Find player" className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-ink-tertiary" /></div>
              <div className="mt-2 max-h-56 overflow-y-auto divide-y divide-border overscroll-contain pb-3">
                {existingCandidates.map((p) => <button key={p.id} onClick={() => enterExistingPick(p)} className="flex w-full items-center justify-between px-2 py-2.5 text-left hover:bg-surface-raised"><span><span className="font-medium text-ink">{p.name}</span><span className="ml-2 text-xs text-ink-tertiary">{p.position}</span></span><span className="font-data text-xs text-ink-secondary">#{playerRankLabel(p, settings, ddRankMap)}</span></button>)}
              </div>
            </div>
            <div className="border border-border bg-surface p-3">
              <p className="font-headline text-sm uppercase text-ink-tertiary">Already entered</p>
              <div className="mt-2 space-y-1.5">{picks.slice(-6).map((pick) => { const p = prospectById.get(pick.playerId); return <div key={pick.overall} className="flex items-center justify-between text-xs"><span className="font-data text-ink-tertiary">{formatPick(pick.overall, teams)}</span><span className="truncate px-2 text-ink-secondary">{p?.name}</span><span className="text-ink-tertiary">{p?.position}</span></div>; })}</div>
            </div>
          </div>
        </div>
      )}

      <div className="mock-draft-toolbar shrink-0 flex flex-col gap-1.5 border-b border-border bg-surface px-3 py-2 sm:mb-4 sm:flex-row sm:items-center sm:justify-between sm:border sm:border-border-strong sm:px-5 sm:py-4">
        <div className="flex items-center gap-3">
          <button onClick={resetDraft} title={recoveryNotice || "Back to draft setup"} aria-label="Back to draft setup" className="flex h-9 w-9 items-center justify-center border border-border-strong text-ink-secondary hover:border-accent hover:text-accent"><ArrowLeft className="h-4 w-4" /></button>
          {viewingBoardAfterComplete && (
            <button
              type="button"
              onClick={() => setViewingBoardAfterComplete(false)}
              className="back-to-results flex shrink-0 items-center gap-2 whitespace-nowrap border border-accent/40 bg-accent/10 px-3 py-2 text-xs font-semibold text-accent"
            >
              <Trophy className="h-3.5 w-3.5" /> Back to results
            </button>
          )}
          {!draftComplete && (<button
            type="button"
            onClick={() => setPaused((v) => !v)}
            aria-pressed={paused}
            title={paused ? "Resume draft" : "Pause draft"}
            className={cn(
              "flex h-9 w-9 items-center justify-center border transition-colors",
              paused ? "border-accent bg-accent/10 text-accent" : "border-border-strong text-ink-secondary hover:border-accent hover:text-accent"
            )}
          >
            {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
          </button>)}
          <div><div className="flex items-center gap-2"><h2 className="font-headline text-base uppercase tracking-tight text-ink">{classYear} Mock Draft</h2><span className="border border-accent/30 bg-accent/10 px-2 py-0.5 font-mono text-[11px] uppercase tracking-widest2 text-accent-dim"><span className="sm:hidden">{engineLabelShort(engine)}</span><span className="hidden sm:inline">{engineLabel(engine)}</span></span>{paused && !draftComplete && <span className="border border-accent/30 bg-accent/10 px-2 py-0.5 font-mono text-[11px] uppercase tracking-widest2 text-accent-dim">Paused</span>}</div><p className="mt-0.5 text-[11px] text-ink-tertiary">{[`${teams} teams`, qbFormat === "SUPERFLEX" ? "Superflex" : "1 QB", ...(teFormat === "TEP" ? ["TEP"] : []), formatPickTimerLabel(pickTimer), "Linear"].join(" · ")}</p></div>
        </div>
        <div
          className={cn(
            "flex items-center gap-2 border px-3 py-1.5",
            pickTimer === "UNTIMED"
              ? "border-border-strong"
              : isUserTurn && remainingSeconds !== null && remainingSeconds <= 10
              ? "border-faller/50 bg-faller/10"
              : "border-accent/40 bg-accent/10"
          )}
        >
          <span className={cn("h-2 w-2 shrink-0 rounded-full", pickTimer === "UNTIMED" ? "bg-riser" : "bg-accent")} />
          {pickTimer !== "UNTIMED" && isUserTurn && remainingSeconds !== null ? (
            <>
              <span className={cn("font-data text-2xl font-bold", remainingSeconds <= 10 ? "text-faller" : "text-ink")}>
                {formatCountdown(remainingSeconds)}
              </span>
              <span className="font-headline text-sm uppercase text-ink-tertiary">per pick</span>
            </>
          ) : (
            <span className="text-sm text-ink-secondary">
              {pickTimer === "UNTIMED" ? "Untimed" : formatPickTimerLabel(pickTimer)}
            </span>
          )}
        </div>
      </div>

      <div className="mock-draft-layout flex min-h-0 min-w-0 flex-1 flex-col gap-0 lg:grid lg:grid-cols-[minmax(0,1.45fr)_minmax(380px,.9fr)] lg:gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="mock-draft-board-panel relative flex h-[48%] min-h-0 min-w-0 shrink-0 flex-col overflow-hidden border-b border-border bg-surface-raised lg:h-auto lg:min-h-0 lg:border lg:border-border-strong">
          {/* Watermark attempt removed — reported directly as looking
              bad at the size needed to actually be visible. Replaced
              with something much quieter: the panel's own background
              is now the same soft surface-raised tone already used
              for the round-banding inside the grid (bg-void here
              would read as literal blank white; this is a color
              choice already established elsewhere on this exact
              board, not a new one). The grid's individual cells still
              carry their own bg-surface/round-tint backgrounds on top
              of this, so nothing about the grid itself changes — this
              only affects the genuinely empty area below it. */}
          <div className="flex shrink-0 items-center justify-between border-b border-border bg-surface px-3 py-2 sm:px-4 sm:py-2.5">
            <div className="flex items-center gap-2">
              {/* "Draft board" label removed — the grid of team
                  columns is self-evidently a board; a text label
                  above it added a full row of height to say something
                  the layout already communicates on its own. Round/
                  Pick promoted straight to the top of this header. */}
              <p className="mock-draft-pick-label font-headline text-sm uppercase leading-none tracking-tight text-ink sm:text-xl lg:text-2xl">
                {draftComplete ? "Draft Complete" : <>Round {currentRound} · Pick {formatPick(currentOverall, teams)}</>}
              </p>
              {isUserTurn && (
                <span className="inline-flex shrink-0 items-center gap-1 border border-accent/40 bg-accent/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-widest2 text-accent-dim">
                  <span className="h-1.5 w-1.5 rounded-full bg-accent" /> Your Pick
                </span>
              )}
            </div>
            <div className="flex items-center gap-1 font-headline text-sm uppercase text-ink-tertiary md:hidden">
              <ChevronLeft className="h-4 w-4" /> swipe <ChevronRight className="h-4 w-4" />
            </div>
            <div className="hidden items-center gap-1 font-headline text-sm uppercase text-ink-tertiary md:flex">
              {visibleTeams[0] === 1 && visibleTeams[1] === teams ? (
                <span>{teams} teams</span>
              ) : (
                <>
                  <button type="button" onClick={() => scrollBoardBy(-1)} disabled={visibleTeams[0] === 1} aria-label="Show earlier teams" className="rounded p-0.5 hover:text-ink disabled:opacity-30">
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span>Teams {visibleTeams[0]}–{visibleTeams[1]} of {teams}</span>
                  <button type="button" onClick={() => scrollBoardBy(1)} disabled={visibleTeams[1] === teams} aria-label="Show later teams" className="rounded p-0.5 hover:text-ink disabled:opacity-30">
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>
          </div>

          <div ref={draftBoardScrollRef} className="mock-board-scroll min-h-0 flex-1 overflow-x-auto overflow-y-hidden overscroll-x-contain scroll-smooth lg:h-auto lg:max-h-[calc(100vh-17rem)] lg:overflow-auto">
            {/* Reverted the grid-line extension entirely, not just
                toned it down — reported directly, correctly: even
                without fake pick data, continuing the grid's own
                divider lines past the real rounds still visually
                claims "more grid exists here," which is genuinely
                misleading for a draft that only has 4 rounds. This
                area now uses nothing that borrows the grid's own
                visual language at all — just a plain, solid, honestly
                empty tone (the panel's own bg-surface-raised showing
                through, set two rounds ago). The border-b lives on
                the grid itself, not this wrapper, so it lands exactly
                at the bottom of the last real round — marking where
                real content ends, not implying anything continues
                past it. */}
            <div
              className="mock-draft-grid-wrap min-h-full p-2 sm:p-3"
              style={{ minWidth: `calc(${teams} * var(--mock-col-width))` }}
            >
              <div className="mock-draft-grid grid border-b border-border" style={{ gridTemplateColumns: `repeat(${teams}, var(--mock-col-width))` }}>
                {/* No scroll-snap: the board scrolls freely between teams,
                    like Sleeper's (snapping made long swipes slower). */}
                {Array.from({ length: teams }, (_, i) => i + 1).map((team) => (
                  <div key={team} className={cn("border-b border-r border-border bg-surface-raised px-1.5 py-1.5", team === slot && "mock-user-draft-column bg-accent/5")}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-data text-[11px] font-semibold", team === slot ? "border-accent bg-accent/10 text-accent" : "border-border-strong bg-surface-raised text-ink-tertiary")}>{team}</span>
                        <span className="truncate text-[11px] font-semibold text-ink-secondary max-md:hidden">Team {team}</span>
                      </span>
                      {team === slot && <span className="text-[11px] text-accent">You</span>}
                    </div>
                  </div>
                ))}

                {Array.from({ length: Math.ceil(maxPicks / teams) }).map((_, roundIndex) => (
                  Array.from({ length: teams }, (_, slotIndex) => {
                    const team = slotIndex + 1;
                    const overall = roundIndex * teams + team;
                    const pick = picks.find((p) => p.overall === overall);
                    const player = pick ? prospectById.get(pick.playerId) : undefined;
                    const pickTier = player ? getTierForFormat(player, qbFormat, teFormat) : undefined;
                    const isCurrent = overall === currentOverall;
                    return (
                      <button
                        key={overall}
                        type="button"
                        onClick={() => pick && setExpandedPick(expandedPick === overall ? null : overall)}
                        className={cn(
                          "relative min-h-[46px] border-b border-r border-l-[3px] border-border p-1.5 text-left transition-colors",
                          // A single prioritized background choice, not
                          // several bg-* utilities layered together —
                          // Tailwind utilities of equal specificity
                          // don't reliably "win" based on className
                          // order, only on their generated CSS source
                          // order, which isn't something to depend on.
                          // Computing one class up front avoids that
                          // risk entirely. The alternating round tint
                          // is intentionally faint (2% opacity) — the
                          // ask was "not drastic," and this is meant
                          // to add quiet rhythm to a grid that reads
                          // as flat with every cell on identical white,
                          // not to introduce a loud striping pattern.
                          isCurrent ? "bg-accent/10 ring-1 ring-inset ring-accent" : team === slot ? "mock-user-draft-column bg-accent/5" : roundIndex % 2 === 1 ? "bg-void/[0.025]" : "bg-surface",
                          pick && "hover:bg-surface-raised"
                        )}
                        style={pickTier ? { borderLeftColor: getTierColor(pickTier) } : undefined}
                      >
                        <span className="absolute right-2 top-2 font-data text-[11px] text-ink-tertiary">{formatPick(overall, teams)}</span>
                        {player ? (
                          // Was a normal-flow text block with the photo
                          // absolutely pinned to the bottom-right corner
                          // over it — for a name that wraps to 2-3 lines
                          // (line-clamp-3 allows exactly that), the text
                          // could extend down far enough to collide with
                          // the photo, since absolute positioning means
                          // neither element accounts for the other's
                          // actual size. Reported directly, with a
                          // screenshot showing "Jeremiah Smith" and "Cam
                          // Coleman" overlapping their own photos. A real
                          // flex row instead: the photo gets a fixed,
                          // reserved width via shrink-0, and the text
                          // column is constrained to whatever's left
                          // (min-w-0 flex-1) — text wraps or truncates
                          // within its own space, never behind the photo,
                          // regardless of how long the name is.
                          <div className="relative flex animate-fade-in items-start gap-1 pt-6 lg:block lg:pt-7">
                            {/* Position badge sits in the cell's top-left corner, level
                                with the pick number, so it never pushes the name down. */}
                            <span className={cn("absolute left-0 top-0 inline-flex rounded-[4px] border px-1 py-px font-mono text-[10px] font-semibold leading-tight", POSITION_CLASS[player.position])}>{player.position}</span>
                            <div className="min-w-0 flex-1 lg:pr-16">
                              <p className="line-clamp-2 break-words text-[11px] font-semibold leading-[1.15] text-ink">{player.name}</p>
                              <p className="mt-1 font-data text-[11px] font-semibold" style={{ color: pickTier ? getTierTextColor(pickTier) : undefined }}><span className="max-md:hidden">{tierHistoryLabel(player, "mock")} </span>{getScoreForFormat(player, qbFormat, teFormat)?.toFixed(1) ?? "TBD"}</p>
                            </div>
                            {player.photoUrl && (
                              <Image
                                src={player.photoUrl}
                                alt=""
                                width={24}
                                height={24}
                                unoptimized
                                className="h-6 w-6 shrink-0 rounded-full object-cover opacity-90 max-md:hidden lg:absolute lg:bottom-2 lg:right-2 lg:h-12 lg:w-12"
                              />
                            )}
                          </div>
                        ) : isCurrent ? (
                          <div className="flex h-full min-h-[40px] items-center justify-center">
                            <div className="text-center">
                              <Sparkles className="mx-auto h-4 w-4 text-accent" />
                              <p className="mt-1 text-[11px] font-semibold text-accent">{isUserTurn ? "Your pick" : "On the clock"}</p>
                            </div>
                          </div>
                        ) : (
                          <div className="flex h-full min-h-[40px] items-end justify-end"><span className="font-mono text-[11px] text-ink-tertiary">—</span></div>
                        )}
                      </button>
                    );
                  })
                ))}
              </div>
            </div>
          </div>

          <div className="hidden border-t border-border bg-surface-raised px-4 py-3 lg:block">
            {paused && !draftComplete ? (
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-ink-secondary"><Pause className="h-3.5 w-3.5 text-accent" /> Draft paused</div>
                <button type="button" onClick={() => setPaused(false)} className="border border-accent/40 bg-accent/10 px-2.5 py-1 font-mono text-[11px] uppercase tracking-widest2 text-accent hover:bg-accent/20">Resume</button>
              </div>
            ) : draftComplete ? (
              <div className="flex items-center gap-2 text-xs text-ink-secondary"><Trophy className="h-3.5 w-3.5 text-accent" /> Draft complete</div>
            ) : computerThinking ? (
              <div className="flex items-center gap-2 text-xs text-ink-secondary"><span className="h-2 w-2 animate-pulse rounded-full bg-accent" /> {engineLabel(engine)} is making a pick…</div>
            ) : isUserTurn ? (
              <div className="flex items-center justify-between gap-3">
                <div><p className="text-[11px] text-accent">On the clock</p><p className="mt-1 text-sm font-semibold text-ink">Your pick: {formatPick(currentOverall, teams)}</p></div>
                {pickTimer === "UNTIMED" || remainingSeconds === null ? (
                  <span className="text-[11px] text-ink-tertiary">No timer</span>
                ) : (
                  <span className={cn("font-data text-2xl font-bold", remainingSeconds <= 10 ? "text-faller" : "text-ink")}>
                    {formatCountdown(remainingSeconds)}
                  </span>
                )}
              </div>
            ) : (
              <div className="text-xs text-ink-secondary">Waiting for the computer to select {formatPick(currentOverall, teams)}.</div>
            )}
          </div>
          {/* "Who could last to my next pick?" (AvailabilityOutlook) is
              turned off for now at the owner's request; the component and
              simulateAvailability are kept so it can come back. */}
        </div>

        <div className={cn("mock-player-panel relative z-20 flex min-h-0 min-w-0 flex-col border-t border-border bg-surface lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-hidden lg:border", mobilePlayersExpanded ? "mobile-expanded" : "h-[52%]", "lg:static lg:h-auto lg:shadow-none")}>
          <div
            className="mock-player-sheet-handle mock-player-header shrink-0 border-b border-border px-3 py-2 sm:px-4 sm:py-2.5"
            onTouchStart={(e) => { mobileSheetTouchStart.current = e.touches[0]?.clientY ?? null; }}
            onTouchEnd={(e) => {
              const start = mobileSheetTouchStart.current;
              const end = e.changedTouches[0]?.clientY;
              mobileSheetTouchStart.current = null;
              if (start == null || end == null) return;
              const delta = end - start;
              if (Math.abs(delta) < 35) return;
              setMobilePlayersExpanded(delta < 0);
            }}
          >
            <button type="button" aria-label={mobilePlayersExpanded ? "Collapse players" : "Expand players"} onClick={() => setMobilePlayersExpanded((v) => !v)} className="mx-auto mb-1.5 block h-1.5 w-10 rounded-full bg-border-strong lg:hidden" />
            <nav aria-label="Mock draft player views" className="grid grid-cols-3 items-stretch rounded-xl bg-surface-raised p-[3px]">
              <button type="button" onClick={() => { closePlayerSearch(); setMobilePlayerTab("available"); setMobilePlayersExpanded(false); }} className={cn("min-h-9 rounded-[9px] px-2 py-1.5 text-[13px] font-semibold transition-colors duration-150", mobilePlayerTab === "available" ? "bg-surface text-accent shadow-[0_1px_3px_rgba(15,23,42,0.08)]" : "text-ink-secondary")}>Players</button>
              <button type="button" onClick={() => { closePlayerSearch(); setMobilePlayerTab("queue"); setMobilePlayersExpanded(false); }} className={cn("min-h-9 rounded-[9px] px-2 py-1.5 text-[13px] font-semibold transition-colors duration-150", mobilePlayerTab === "queue" ? "bg-surface text-accent shadow-[0_1px_3px_rgba(15,23,42,0.08)]" : "text-ink-secondary")}>
                <span className="inline-flex items-center gap-1">Queue{queue.length > 0 && <span className="rounded-full bg-accent/15 px-1.5 py-0.5 text-[11px] text-accent">{queue.length}</span>}</span>
              </button>
              <button type="button" onClick={() => { closePlayerSearch(); setMobilePlayerTab("team"); setMobilePlayersExpanded(false); }} className={cn("min-h-9 rounded-[9px] px-2 py-1.5 text-[13px] font-semibold transition-colors duration-150", mobilePlayerTab === "team" ? "bg-surface text-accent shadow-[0_1px_3px_rgba(15,23,42,0.08)]" : "text-ink-secondary")}>My Team</button>
            </nav>
          </div>

          {/* Best Available/Best Fit callout removed entirely — was
              here, but reported directly as consuming too much
              vertical space before the actual player list even
              starts. The same information (rank #1, tier, DD Score)
              is still the very first row of the list itself, just
              without a second, separate section repeating it above
              the list. */}

          <div className={cn("mock-player-controls border-b border-border px-3 py-2", mobilePlayerTab !== "available" && "hidden lg:block")}>
            {searchOpen ? (
              <div className="flex min-h-10 items-center gap-2 rounded-xl border border-border-strong bg-surface-raised px-3 py-1.5">
                <Search className="h-4 w-4 shrink-0 text-ink-tertiary" />
                <input
                  ref={searchInputRef}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Escape") closePlayerSearch(); }}
                  placeholder="Search players"
                  inputMode="search"
                  enterKeyHint="search"
                  autoComplete="off"
                  className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-ink-tertiary"
                />
                {search && (
                  <button type="button" onClick={closePlayerSearch} aria-label="Clear search and return to players" className="flex h-8 w-8 shrink-0 items-center justify-center text-ink-tertiary hover:text-ink">
                    <X className="h-4 w-4" />
                  </button>
                )}
                <button type="button" onClick={closePlayerSearch} className="shrink-0 px-1 py-1 font-mono text-[11px] font-semibold uppercase tracking-widest2 text-accent">Cancel</button>
              </div>
            ) : (
              <div className="flex items-center gap-2 overflow-x-auto">
                <button type="button" onClick={() => setSearchOpen(true)} aria-label="Search players" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border-strong bg-surface text-ink-tertiary hover:text-ink">
                  <Search className="h-4 w-4" />
                </button>
                {activeSyncedNeeds && (
                  <button type="button" onClick={() => setPositionFilter("SUGGESTED")} className={cn("flex h-10 shrink-0 items-center rounded-full border px-3.5 text-[13px] font-semibold transition-colors", positionFilter === "SUGGESTED" ? "border-accent bg-accent text-white" : "border-accent/50 bg-accent/10 text-accent hover:bg-accent/20")}>
                    {activeSyncedNeeds.bpaMode ? "Best Available" : "Suggested"}
                  </button>
                )}
                {(["ALL", "QB", "RB", "WR", "TE"] as const).map((pos) => (
                  <button key={pos} type="button" onClick={() => setPositionFilter(pos)} className={cn("flex h-10 min-w-10 shrink-0 items-center justify-center rounded-full border px-3.5 text-[13px] font-semibold transition-colors", positionFilter === pos ? "border-accent bg-accent text-white" : "border-border-strong bg-surface text-ink-secondary hover:text-ink")}>{pos === "ALL" ? "All" : pos}</button>
                ))}
                <Filter className="ml-auto h-4 w-4 shrink-0 text-ink-tertiary" />
              </div>
            )}
          </div>

          {/* pb-6 alone (24px, no safe-area awareness) wasn't enough:
              this whole shell is `fixed ... bottom-0`, flush to the
              actual viewport edge rather than routed through the
              site's global pb-24 wrapper (which every other page
              relies on to clear the safe area) — that wrapper can't
              reach in here regardless, since fixed positioning
              ignores ancestor padding. On a notched/home-indicator
              phone the last visible pick in this list — Players,
              Queue, or My Team, all three share this one scroll
              container — could end up sitting right under or partly
              behind the home-indicator gesture area. */}
          <div className="mock-player-list min-h-0 flex-1 overflow-y-auto overscroll-y-contain pb-[calc(1.5rem+env(safe-area-inset-bottom))] [scrollbar-gutter:stable] [-webkit-overflow-scrolling:touch] lg:h-[calc(100vh-15rem)] lg:max-h-[calc(100vh-15rem)] lg:pb-6">
            {mobilePlayerTab === "team" ? (
              <>
                {/* Answers "what is my team missing" directly in the
                    one place that question naturally comes up —
                    genuinely absent before this (My Team only ever
                    listed picks, no needs summary anywhere). Only
                    renders with real synced-needs data behind it, the
                    same real signal Best Fit and the Need badges
                    already use — this mock draft has no roster-
                    construction data to fall back on for a
                    non-synced draft, so there's nothing honest to
                    say there, and it correctly says nothing. */}
                {activeSyncedNeeds && !activeSyncedNeeds.bpaMode && (() => {
                  const stillNeeded = activeSyncedNeeds.needs.filter(
                    (n) => n.needScore > 0 && isPositionStillSuggested(n.position, activeSyncedNeeds, userPositionCounts)
                  );
                  if (!stillNeeded.length) return null;
                  return (
                    <div className="border-b border-accent/30 bg-accent/5 px-3 py-2 sm:px-4">
                      <span className="text-[11px] font-semibold text-accent">Still needed: </span>
                      <span className="text-xs text-ink">{stillNeeded.map((n) => n.position).join(", ")}</span>
                    </div>
                  );
                })()}
              {/* Genuinely grouped by real drafted position, not a fake
                  starting-lineup slot grid (QB/RB1/RB2/WR1.../FLEX) —
                  this mock draft has no configured roster-construction
                  data anywhere (checked directly: no starting-slot
                  counts exist in MockSettings), so a slot grid would be
                  inventing structure the system was never told about.
                  Real picks, grouped by their real position, is the
                  honest version of the same idea. */}
              {userPicks.length ? (
                POSITION_ORDER.filter((pos) => userPicks.some((p) => p.position === pos)).map((pos) => {
                  const group = userPicks.filter((p) => p.position === pos);
                  return (
                    <div key={pos}>
                      <div className="flex items-center justify-between border-b border-border bg-surface-raised px-3 py-1.5 sm:px-4">
                        <span className="text-[11px] font-semibold text-ink-tertiary">{pos}</span>
                        <span className="font-data text-[11px] text-ink-tertiary">{group.length}</span>
                      </div>
                      {group.map((p) => (
                        <div key={p.id} className="flex items-center gap-3 border-b border-border px-3 py-2 sm:px-4">
                          <span className="w-7 shrink-0 text-right font-data text-[11px] text-ink-tertiary">{formatPick(picks.find((x) => x.playerId === p.id)?.overall ?? 0, teams)}</span>
                          <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-ink">{p.name}</p><p className="mt-1 text-[11px] text-ink-tertiary">{p.school ?? ""} · {tierHistoryLabel(p, "mock")} {getScoreForFormat(p, qbFormat, teFormat)?.toFixed(1) ?? "TBD"}</p></div>
                        </div>
                      ))}
                    </div>
                  );
                })
              ) : (
                <div className="p-8 text-center text-sm text-ink-tertiary">No players drafted yet.</div>
              )}
              </>
            ) : mobilePlayerTab === "queue" ? (
              queue.length ? (
                queue.map((id) => {
                  const qp = prospectById.get(id);
                  if (!qp) return null;
                  const qScore = getScoreForFormat(qp, qbFormat, teFormat);
                  const qTier = getTierForFormat(qp, qbFormat, teFormat);
                  return (
                    <div key={id} className="flex items-center gap-3 border-b border-border px-3 py-2 sm:px-4">
                      <span className={cn("h-2 w-2 shrink-0 rounded-full", POSITION_DOT[qp.position])} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-ink">{qp.name}</p>
                        <p className="mt-1 text-[11px] text-ink-tertiary">{qp.position} · {qTier ?? "TBD"} · {tierHistoryLabel(qp, "mock")} {qScore?.toFixed(1) ?? "TBD"}</p>
                      </div>
                      {isUserTurn && !computerThinking && (
                        <button type="button" onClick={() => makePick(qp, true)} className="shrink-0 bg-accent px-3 py-2 text-xs font-semibold text-white hover:bg-accent-dim">Pick</button>
                      )}
                      <button type="button" onClick={() => toggleQueued(id)} aria-label={`Remove ${qp.name} from queue`} className="shrink-0 text-ink-tertiary hover:text-faller"><X className="h-3.5 w-3.5" /></button>
                    </div>
                  );
                })
              ) : (
                <div className="p-8 text-center text-sm text-ink-tertiary">No players queued yet. Add targets from the available list.</div>
              )
            ) : (
              <>
              <div className="hidden items-center justify-end border-b border-border px-4 py-1.5 lg:flex">
                <button type="button" onClick={toggleMetricColumns} aria-pressed={showMetricColumns} className="relative text-xs font-medium text-accent after:absolute after:-inset-y-2.5 after:inset-x-0 after:content-[''] hover:underline">
                  {showMetricColumns ? "Hide profile metrics" : "Show profile metrics"}
                </button>
              </div>
              <div className={cn("mock-player-rows-scroll overflow-x-auto", !showMetricColumns && "mock-metrics-hidden")}>
                <div className="mock-player-scroll-content w-max min-w-full">
              {filteredAvailable.map((p, idx) => {
              const rank = playerRankLabel(p, settings, ddRankMap);
              const score = getScoreForFormat(p, qbFormat, teFormat);
              const tier = getTierForFormat(p, qbFormat, teFormat);
              // filteredAvailable is already rank-sorted (see its own
              // comment above), so comparing each player's tier
              // against the one immediately before it in this same
              // list is a real, correct way to detect where a tier
              // genuinely ends — not a guess or a separate
              // recomputation, just reading the order that's already
              // there. Only renders when both tiers are real (not
              // TBD) and actually differ, so a run of same-tier
              // players never gets a break drawn between them.
              const prevPlayer = idx > 0 ? filteredAvailable[idx - 1] : null;
              const prevTier = prevPlayer ? getTierForFormat(prevPlayer, qbFormat, teFormat) : null;
              // The first group gets its label too, so the top tier isn't left unnamed.
              const showTierBreak = !!tier && (idx === 0 || (!!prevTier && tier !== prevTier));
              const communityPlayer =
                community.get(normalizePlayerName(p.name)) ??
                community.get(p.name.trim().toLowerCase()) ??
                community.get(p.name.trim().toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\.?$/i, "").trim());
              const cr = communityPlayer?.rank;
              const diff = typeof rank === "number" && cr ? cr - rank : null;
              const canPick = isUserTurn && !computerThinking;
              const isSuggested =
                positionFilter !== "SUGGESTED" &&
                !!activeSyncedNeeds &&
                !activeSyncedNeeds.bpaMode &&
                isPositionStillSuggested(p.position, activeSyncedNeeds, userPositionCounts);
              return (
                <Fragment key={p.id}>
                  {showTierBreak && (
                    <div
                      className="mock-player-tier-break border-b border-border bg-surface-raised px-3 py-1.5 sm:px-4"
                    >
                      <span className="text-[11px] font-semibold uppercase tracking-[0.14em]" style={{ color: tier ? getTierTextColor(tier) : undefined }}>
                        {tier}
                      </span>
                    </div>
                  )}
                  <AvailablePlayerRow
                    p={p}
                    rank={rank}
                    score={score}
                    tier={tier}
                    cr={cr}
                    diff={diff}
                    canPick={canPick}
                    isSuggested={isSuggested}
                    positionTierHitRates={positionTierHitRates}
                    queue={queue}
                    toggleQueued={toggleQueued}
                    setExpandedPlayerId={setExpandedPlayerId}
                    closePlayerSearch={closePlayerSearch}
                    makePick={makePick}
                  />
                </Fragment>
              );
            })}
                </div>
              </div>
              </>
            )}
            {mobilePlayerTab === "available" && !filteredAvailable.length && <div className="p-8 text-center text-sm text-ink-tertiary">No players match your search.</div>}
          </div>

          <div className="hidden border-t border-border bg-surface-raised px-4 py-3 lg:block">
            {engine !== "DD" && (communitySource === "loading" || communitySource === "unavailable") ? (
              <div className="mb-2 text-[11px] text-ink-tertiary">Community board: {getCommunityFormatLabel(qbFormat, teFormat)} · Source: FantasyCalc</div>
            ) : null}
            {engine !== "DD" && communitySource === "loading" ? (
              <div className="flex items-center gap-2 text-xs text-ink-secondary"><span className="h-2 w-2 animate-pulse rounded-full bg-accent" /> Loading Community Rankings before the computer starts drafting…</div>
            ) : engine !== "DD" && communitySource === "unavailable" ? (
              <div className="flex items-center justify-between gap-3 text-xs text-ink-secondary"><span>FantasyCalc Community Rankings are currently unavailable, so computer picks are paused.</span><button type="button" onClick={() => window.location.reload()} className="shrink-0 border border-border-strong px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-widest2 text-ink hover:border-accent hover:text-accent">Retry</button></div>
            ) : paused && !draftComplete ? <div className="flex items-center justify-between gap-3"><div className="flex items-center gap-2 text-xs text-ink-secondary"><Pause className="h-3.5 w-3.5 text-accent" /> Draft paused</div><button type="button" onClick={() => setPaused(false)} className="border border-accent/40 bg-accent/10 px-2.5 py-1 font-mono text-[11px] uppercase tracking-widest2 text-accent hover:bg-accent/20">Resume</button></div> : draftComplete ? <div className="flex items-center gap-2 text-xs text-ink-secondary"><Trophy className="h-3.5 w-3.5 text-accent" /> Draft complete</div> : computerThinking ? <div className="flex items-center gap-2 text-xs text-ink-secondary"><span className="h-2 w-2 animate-pulse rounded-full bg-accent" /> {engineLabel(engine)} is making a pick…</div> : isUserTurn ? <div className="flex items-center justify-between gap-3"><div><p className="text-[11px] text-accent">On the clock</p><p className="mt-1 text-sm font-semibold text-ink">Your pick: {formatPick(currentOverall, teams)}</p></div>{pickTimer === "UNTIMED" || remainingSeconds === null ? <span className="text-[11px] text-ink-tertiary">No timer</span> : <span className={cn("font-data text-2xl font-bold", remainingSeconds <= 10 ? "text-faller" : "text-ink")}>{formatCountdown(remainingSeconds)}</span>}</div> : <div className="text-xs text-ink-secondary">Waiting for the computer to select {formatPick(currentOverall, teams)}.</div>}
          </div>
        </div>
      </div>

      {(expandedPick || expandedPlayerId) && (
        <DialogSurface onClose={() => { setExpandedPick(null); setExpandedPlayerId(null); }} aria-label="Player details"  className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto px-4 pb-8 pt-20 sm:items-center sm:py-12">
          {/* pt-20, not a symmetric py-8 — the site navbar is a fixed
              64px (h-16) sticky element sitting above this modal's own
              z-index. A symmetric 32px top offset put this modal's
              close button (absolute top-4 within it) at roughly 48px
              from the true top of the viewport — inside the navbar's
              own 64px zone, making it genuinely hard to tap precisely
              without also hitting navbar controls. 80px clears the
              navbar with real room to spare. Desktop's sm:items-center
              already avoids this since centering doesn't pin content
              near the top at all, so only the mobile value needed to
              change. */}
          {/* Same real modal pattern already used for global Search
              (fixed inset-0 backdrop + a separately centered content
              wrapper), not the small bottom-right anchored box this
              was before. Now also the same modal an available-list row
              opens, not a second, different inline-expand behavior —
              reported directly: tapping a player in the available list
              expanded inline within the scrollable panel, which meant
              the rich card content was never fully visible without
              scrolling an already-scrolled, height-constrained sheet.
              One interaction, one real popup, everywhere a player can
              be opened from. */}
          <div className="fixed inset-0 animate-fade-in bg-void/80 backdrop-blur-sm" onClick={() => { setExpandedPick(null); setExpandedPlayerId(null); }} />
          <div className="relative z-10 max-h-[85dvh] overflow-y-auto w-full max-w-2xl shrink-0 self-start animate-fade-in-up border border-border-strong bg-surface p-5 shadow-2xl [animation-duration:200ms] sm:self-center sm:p-7">
            <button onClick={() => { setExpandedPick(null); setExpandedPlayerId(null); }} aria-label="Close player details" className="absolute right-4 top-4 z-10 flex h-8 w-8 items-center justify-center border border-border bg-surface text-ink-tertiary hover:text-ink">
              <ChevronDown className="h-4 w-4" />
            </button>
            {(() => {
              const pick = expandedPick ? picks.find((x) => x.overall === expandedPick) : undefined;
              const prospect = pick ? prospectById.get(pick.playerId) : expandedPlayerId ? prospectById.get(expandedPlayerId) : undefined;
              if (!prospect) return null;
              const pickTier = getTierForFormat(prospect, qbFormat, teFormat);
              const pickCommunityPlayer =
                community.get(normalizePlayerName(prospect.name)) ??
                community.get(prospect.name.trim().toLowerCase()) ??
                community.get(prospect.name.trim().toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\.?$/i, "").trim());
              const pickCr = pickCommunityPlayer?.rank;
              const pickRank = playerRankLabel(prospect, settings, ddRankMap);
              const pickDiff = typeof pickRank === "number" && pickCr ? pickCr - pickRank : null;
              return (
                <div>
                  {/* Pick/team context only makes sense for an actual
                      completed pick — an available player hasn't been
                      drafted by anyone yet, so there's no "1.08 · Team
                      8" to show for them. */}
                  {pick && (
                    <p className="pr-8 font-tech text-[11px] uppercase tracking-widest2 text-ink-tertiary"><span className="font-data">{formatPick(pick.overall, teams)}</span> · Team <span className="font-data">{pick.slot}</span></p>
                  )}
                  <div className={cn(pick && "mt-3")}>
                    <MockDraftPlayerCard
                      prospect={prospect}
                      rank={pickRank}
                      score={getScoreForFormat(prospect, qbFormat, teFormat)}
                      tier={pickTier}
                      tierSampleSize={pickTier ? positionTierHitRates.get(`sample:${playerScoreStage(prospect, "mock")}:${prospect.position}:${pickTier}`) : undefined}
                      tierHitRate={pickTier ? positionTierHitRates.get(`${playerScoreStage(prospect, "mock")}:${prospect.position}:${pickTier}`) : undefined}
                      communityRank={pickCr}
                      communityDiff={pickDiff}
                      qbFormat={qbFormat}
                      teFormat={teFormat}
                      classPool={initialProspects}
                    />
                  </div>
                  {/* An available (not yet drafted) player can still be
                      picked or queued right from the modal — closing
                      it first just to reach the same Pick button on
                      the row behind it would be exactly the kind of
                      unnecessary navigation this whole pass is trying
                      to remove. */}
                  {!pick && (
                    <div className="mt-4 flex gap-2 border-t border-border pt-4">
                      <button
                        type="button"
                        onClick={() => toggleQueued(prospect.id)}
                        className={cn("flex flex-1 items-center justify-center gap-1.5 border px-3 py-2.5 text-xs font-semibold", queue.includes(prospect.id) ? "border-accent/40 bg-accent/10 text-accent" : "border-border text-ink-secondary hover:text-ink")}
                      >
                        <Bookmark className="h-5 w-5" fill={queue.includes(prospect.id) ? "currentColor" : "none"} />
                        {queue.includes(prospect.id) ? "Queued" : "Add to Queue"}
                      </button>
                      {isUserTurn && !computerThinking && (
                        <button
                          type="button"
                          onClick={() => { makePick(prospect, true); setExpandedPlayerId(null); }}
                          className="flex-1 bg-accent px-3 py-2.5 text-xs font-semibold text-white hover:bg-accent-dim"
                        >
                          Pick
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </DialogSurface>
      )}
    </section>
  );
}

