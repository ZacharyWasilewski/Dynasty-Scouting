import { query } from "@/lib/db";
import { matchKey } from "@/lib/collegePhotos";
import { schoolMatchesSubtitle } from "@/lib/schoolNames";
import {
  parseAthleteStatsResponse,
  parseCoreSeasonStats,
  hasProduction,
  type CollegeSeasonRow,
} from "@/lib/collegeStatsModel";

/**
 * College stats, swept from ESPN once and stored in our own Postgres so a
 * profile view never calls ESPN. This module is deliberately independent of the
 * photo / logo lookups: it only reads their public helpers (name matching and
 * school-name matching) and never writes to their caches.
 *
 * ESPN's API is undocumented, so everything is best-effort: a player ESPN can't
 * match unambiguously gets no stats (never someone else's), and the outcome of
 * every attempt is recorded so a sweep can resume and so misses are visible.
 */

const TIMEOUT_MS = 8000;
const CONCURRENCY = 3;
const GAP_MS = 150;

export type StatsOutcome = "found" | "no-match" | "ambiguous" | "no-stats" | "error";

let schemaPromise: Promise<void> | null = null;
function ensureStatsSchema(): Promise<void> {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      await query(`
        CREATE TABLE IF NOT EXISTS college_stats (
          player_id text NOT NULL,
          season integer NOT NULL,
          team text NOT NULL DEFAULT '',
          data jsonb NOT NULL,
          PRIMARY KEY (player_id, season, team)
        )`);
      await query(`
        CREATE TABLE IF NOT EXISTS college_stats_sweep (
          player_id text PRIMARY KEY,
          espn_id text,
          outcome text NOT NULL,
          detail text,
          source text,
          swept_at timestamptz NOT NULL DEFAULT now()
        )`);
    })().catch((err) => {
      schemaPromise = null;
      throw err;
    });
  }
  return schemaPromise;
}

async function fetchJson(url: string): Promise<{ status: number; json: unknown | null; text?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal, cache: "no-store", headers: { accept: "application/json" } });
    const text = await res.text();
    try {
      return { status: res.status, json: JSON.parse(text), text };
    } catch {
      return { status: res.status, json: null, text };
    }
  } catch {
    return { status: 0, json: null };
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------ ESPN lookup ------------------------------ */

interface Candidate { id: string; text: string; subtitle: string }

function searchUrls(name: string): string[] {
  const q = encodeURIComponent(name);
  return [
    `https://site.web.api.espn.com/apis/search/v2?region=us&lang=en&query=${q}&limit=10&mode=prefix&page=1`,
    `https://site.web.api.espn.com/apis/common/v3/search?query=${q}&limit=10&type=player&sport=football`,
  ];
}

/** Same-name entries of any league, as short strings, for the admin test output. */
function describeEntries(json: unknown, key: string): string[] {
  const root = json as { items?: unknown; results?: unknown } | null;
  const items: Record<string, unknown>[] = [];
  if (Array.isArray(root?.items)) items.push(...(root!.items as Record<string, unknown>[]));
  if (Array.isArray(root?.results)) {
    for (const r of root!.results as { contents?: unknown }[]) {
      if (Array.isArray(r?.contents)) items.push(...(r.contents as Record<string, unknown>[]));
    }
  }
  return items
    .filter((i) => { const d = (i.displayName ?? i.name ?? i.fullName) as string | undefined; return d && matchKey(d) === key; })
    .map((i) => `${String(i.uid ?? "?")} | ${String(i.position ?? "")} | ${String(i.subtitle ?? i.description ?? "")}`);
}

function collegeCandidates(json: unknown, key: string): Candidate[] {
  const root = json as { items?: unknown; results?: unknown } | null;
  const items: Record<string, unknown>[] = [];
  if (Array.isArray(root?.items)) items.push(...(root!.items as Record<string, unknown>[]));
  if (Array.isArray(root?.results)) {
    for (const r of root!.results as { contents?: unknown }[]) {
      if (Array.isArray(r?.contents)) items.push(...(r.contents as Record<string, unknown>[]));
    }
  }
  const out: Candidate[] = [];
  for (const item of items) {
    const display = (item.displayName ?? item.name ?? item.fullName) as string | undefined;
    if (!display || matchKey(display) !== key) continue;
    if (item.sport && item.sport !== "football") continue;
    const uid = String(item.uid ?? "");
    const id = /~a:(\d+)/.exec(uid)?.[1];
    // Only college-football entries (league 23): stats must come from the college record.
    if (!id || /~l:(\d+)/.exec(uid)?.[1] !== "23") continue;
    out.push({ id, text: `${item.position ?? ""} ${item.subtitle ?? ""} ${item.description ?? ""}`.toUpperCase(), subtitle: String(item.subtitle ?? "") });
  }
  return out;
}

export type ResolveResult =
  | { ok: true; espnId: string }
  | { ok: false; outcome: "no-match" | "ambiguous" | "error"; detail: string };

export async function resolveCollegeAthlete(name: string, position: string, school?: string): Promise<ResolveResult> {
  const key = matchKey(name);
  let anyOk = false;
  let candidates: Candidate[] = [];
  const seen: string[] = [];
  for (const url of searchUrls(name)) {
    const r = await fetchJson(url);
    if (r.status !== 200 || !r.json) continue;
    anyOk = true;
    seen.push(...describeEntries(r.json, key));
    candidates = collegeCandidates(r.json, key);
    if (candidates.length > 0) break;
  }
  if (!anyOk) return { ok: false, outcome: "error", detail: "ESPN search unreachable" };
  if (candidates.length === 0) return { ok: false, outcome: "no-match", detail: `no college-football entry with this name. ESPN returned: ${seen.length ? [...new Set(seen)].join(" ;; ") : "no same-name entries at all"}` };

  let ids = [...new Set(candidates.map((c) => c.id))];
  if (ids.length > 1) {
    const byPos = candidates.filter((c) => c.text.includes(position.toUpperCase()));
    const bySchool = (list: Candidate[]) => list.filter((c) => schoolMatchesSubtitle(school, c.subtitle) !== false);
    const narrowed = bySchool(byPos);
    ids = [...new Set((narrowed.length > 0 ? narrowed : byPos.length === 0 ? bySchool(candidates) : byPos).map((c) => c.id))];
    if (ids.length > 1) {
      const exact = candidates.filter((c) => schoolMatchesSubtitle(school, c.subtitle) === true && (byPos.length === 0 || byPos.includes(c)));
      const exactIds = [...new Set(exact.map((c) => c.id))];
      if (exactIds.length === 1) ids = exactIds;
    }
  }
  if (ids.length !== 1) return { ok: false, outcome: "ambiguous", detail: `${ids.length} college entries match` };
  return { ok: true, espnId: ids[0]! };
}

const STATS_URLS = (id: string) => [
  `https://site.web.api.espn.com/apis/common/v3/sports/football/college-football/athletes/${id}/stats`,
  `https://site.web.api.espn.com/apis/common/v3/sports/football/college-football/athletes/${id}/stats?region=us&lang=en&contentorigin=espn`,
  `https://site.api.espn.com/apis/common/v3/sports/football/college-football/athletes/${id}/stats`,
];

export interface FetchedStats {
  rows: CollegeSeasonRow[];
  source: string;
  /** Short note on what happened, for the admin diagnostics. */
  detail: string;
}

/** Fetches every college season for one ESPN athlete. */
export async function fetchCollegeStats(espnId: string, seasonsHint: number[]): Promise<FetchedStats> {
  const notes: string[] = [];
  for (const url of STATS_URLS(espnId)) {
    const r = await fetchJson(url);
    const path = new URL(url).host;
    if (r.status !== 200 || !r.json) { notes.push(`${path} -> ${r.status}`); continue; }
    const rows = parseAthleteStatsResponse(r.json).filter(hasProduction);
    notes.push(`${path} -> 200, ${rows.length} season rows`);
    if (rows.length > 0) return { rows, source: "espn-athlete-stats", detail: notes.join("; ") };
  }
  // Fallback: ESPN's core API, one request per season.
  const rows: CollegeSeasonRow[] = [];
  for (const season of seasonsHint) {
    const r = await fetchJson(`https://sports.core.api.espn.com/v2/sports/football/leagues/college-football/seasons/${season}/types/2/athletes/${espnId}/statistics/0`);
    if (r.status === 200 && r.json) {
      const row = parseCoreSeasonStats(r.json, season);
      if (row && hasProduction(row)) rows.push(row);
    }
    await sleep(GAP_MS);
  }
  notes.push(`core api (${seasonsHint.length} seasons) -> ${rows.length} rows`);
  return { rows, source: "espn-core", detail: notes.join("; ") };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* -------------------------------- storage -------------------------------- */

async function saveStats(playerId: string, espnId: string, fetched: FetchedStats): Promise<void> {
  await ensureStatsSchema();
  await query(`DELETE FROM college_stats WHERE player_id = $1`, [playerId]);
  for (const row of fetched.rows) {
    await query(
      `INSERT INTO college_stats (player_id, season, team, data) VALUES ($1, $2, $3, $4::jsonb)
       ON CONFLICT (player_id, season, team) DO UPDATE SET data = EXCLUDED.data`,
      [playerId, row.season, row.team ?? row.teamId ?? "", JSON.stringify(row)]
    );
  }
  await recordOutcome(playerId, espnId, "found", `${fetched.rows.length} seasons`, fetched.source);
}

async function recordOutcome(playerId: string, espnId: string | null, outcome: StatsOutcome, detail: string, source?: string): Promise<void> {
  await ensureStatsSchema();
  await query(
    `INSERT INTO college_stats_sweep (player_id, espn_id, outcome, detail, source, swept_at) VALUES ($1, $2, $3, $4, $5, now())
     ON CONFLICT (player_id) DO UPDATE SET espn_id = EXCLUDED.espn_id, outcome = EXCLUDED.outcome, detail = EXCLUDED.detail, source = EXCLUDED.source, swept_at = now()`,
    [playerId, espnId, outcome, detail, source ?? null]
  );
}

/** Stored season rows for one player, oldest first. Empty on any failure so a
 *  profile page never breaks because of the stats feature. */
export async function getCollegeStats(playerId: string): Promise<CollegeSeasonRow[]> {
  try {
    await ensureStatsSchema();
    const res = await query<{ data: CollegeSeasonRow }>(`SELECT data FROM college_stats WHERE player_id = $1 ORDER BY season, team`, [playerId]);
    return res.map((r) => r.data);
  } catch (err) {
    console.error("[college-stats] read failed:", err);
    return [];
  }
}

/* --------------------------------- sweep --------------------------------- */

export interface SweepTarget { id: string; name: string; position: string; school?: string; draftClass?: string }

interface SweepState {
  running: boolean;
  total: number;
  done: number;
  found: number;
  skipped: number;
  failed: number;
  startedAt: number | null;
  finishedAt: number | null;
  current: string | null;
  cancel: boolean;
}

const state: SweepState = { running: false, total: 0, done: 0, found: 0, skipped: 0, failed: 0, startedAt: null, finishedAt: null, current: null, cancel: false };

export function getSweepProgress(): Omit<SweepState, "cancel"> {
  const { cancel: _cancel, ...rest } = state;
  void _cancel;
  return rest;
}

export function cancelSweep(): void {
  state.cancel = true;
}

function seasonsFor(target: SweepTarget): number[] {
  const draft = Number(target.draftClass);
  const last = Number.isFinite(draft) && draft > 2000 ? draft - 1 : new Date().getFullYear();
  const out: number[] = [];
  for (let y = last - 6; y <= last; y++) out.push(y);
  return out;
}

/** One player: resolve, fetch, store. Never throws. */
export async function sweepPlayer(target: SweepTarget): Promise<StatsOutcome> {
  try {
    const resolved = await resolveCollegeAthlete(target.name, target.position, target.school);
    if (!resolved.ok) {
      await recordOutcome(target.id, null, resolved.outcome, resolved.detail);
      return resolved.outcome;
    }
    const fetched = await fetchCollegeStats(resolved.espnId, seasonsFor(target));
    if (fetched.rows.length === 0) {
      await recordOutcome(target.id, resolved.espnId, "no-stats", fetched.detail);
      return "no-stats";
    }
    await saveStats(target.id, resolved.espnId, fetched);
    return "found";
  } catch (err) {
    console.error("[college-stats] sweep error for", target.id, err);
    try { await recordOutcome(target.id, null, "error", String(err).slice(0, 200)); } catch { /* ignore */ }
    return "error";
  }
}

/**
 * Starts a background sweep and returns immediately. Players already resolved
 * (found / no-stats / no-match / ambiguous) are skipped unless `force`; players
 * that errored are always retried, so a deploy that interrupts the run can just
 * be started again.
 */
export async function startSweep(targets: SweepTarget[], options: { force?: boolean } = {}): Promise<{ started: boolean; reason?: string; queued: number }> {
  if (state.running) return { started: false, reason: "A sweep is already running.", queued: 0 };
  await ensureStatsSchema();
  const done = new Set<string>();
  if (!options.force) {
    const res = await query<{ player_id: string }>(`SELECT player_id FROM college_stats_sweep WHERE outcome <> 'error'`);
    for (const r of res) done.add(r.player_id);
  }
  const queue = targets.filter((t) => !done.has(t.id));
  Object.assign(state, { running: true, total: queue.length, done: 0, found: 0, skipped: targets.length - queue.length, failed: 0, startedAt: Date.now(), finishedAt: null, current: null, cancel: false });

  void (async () => {
    let next = 0;
    const worker = async () => {
      while (!state.cancel) {
        const i = next++;
        if (i >= queue.length) return;
        const t = queue[i]!;
        state.current = t.name;
        const outcome = await sweepPlayer(t);
        state.done++;
        if (outcome === "found") state.found++;
        else if (outcome === "error") state.failed++;
        await sleep(GAP_MS);
      }
    };
    try {
      await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    } finally {
      state.running = false;
      state.finishedAt = Date.now();
      state.current = null;
    }
  })();
  return { started: true, queued: queue.length };
}

/** Outcome counts across everything swept so far, for the admin panel. */
export async function getSweepSummary(): Promise<{ outcome: string; count: number }[]> {
  try {
    await ensureStatsSchema();
    const res = await query<{ outcome: string; count: string }>(`SELECT outcome, count(*)::text AS count FROM college_stats_sweep GROUP BY outcome ORDER BY outcome`);
    return res.map((r) => ({ outcome: r.outcome, count: Number(r.count) }));
  } catch {
    return [];
  }
}

/** Diagnostics for one player without writing anything: what ESPN returns at each step. */
export async function probePlayer(target: SweepTarget): Promise<Record<string, unknown>> {
  const resolved = await resolveCollegeAthlete(target.name, target.position, target.school);
  if (!resolved.ok) return { step: "resolve", ...resolved };
  const urls = STATS_URLS(resolved.espnId);
  const first = await fetchJson(urls[0]!);
  const fetched = await fetchCollegeStats(resolved.espnId, seasonsFor(target));
  return {
    step: "stats",
    espnId: resolved.espnId,
    firstUrl: urls[0],
    firstStatus: first.status,
    firstBodyStart: (first.text ?? "").slice(0, 1500),
    parsed: fetched.rows,
    source: fetched.source,
    detail: fetched.detail,
  };
}
