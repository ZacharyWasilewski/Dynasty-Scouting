import { query } from "@/lib/db";
import { matchKey } from "@/lib/collegePhotos";
import { schoolMatchesSubtitle } from "@/lib/schoolNames";
import {
  parseAthleteStatsResponse,
  parseCoreSeasonStats,
  parseGamelogGames,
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

interface Candidate { id: string; league: "23" | "28"; text: string; subtitle: string }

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
    // College-football records (23) carry college stats directly. A drafted player's
    // college stats live under his NFL record (28), so those are accepted too (verified later).
    const league = /~l:(\d+)/.exec(uid)?.[1];
    if (!id || (league !== "23" && league !== "28")) continue;
    out.push({ id, league, text: `${item.position ?? ""} ${item.subtitle ?? ""} ${item.description ?? ""}`.toUpperCase(), subtitle: String(item.subtitle ?? "") });
  }
  return out;
}

export interface AthleteChoice { espnId: string; league: "23" | "28" }

export type ResolveResult =
  | { ok: true; choices: AthleteChoice[] }
  | { ok: false; outcome: "no-match" | "ambiguous" | "error"; detail: string };

/** What an NFL record says about where the player came from and when he was drafted. */
async function nflRecordInfo(id: string): Promise<{ college?: string; draftYear?: number }> {
  const r = await fetchJson(`https://site.web.api.espn.com/apis/common/v3/sports/football/nfl/athletes/${id}`);
  const a = (r.json as { athlete?: { college?: { name?: string; shortName?: string; displayName?: string }; draft?: { year?: number | string } } } | null)?.athlete;
  const year = Number(a?.draft?.year);
  return { college: a?.college?.name ?? a?.college?.displayName ?? a?.college?.shortName, draftYear: Number.isFinite(year) && year > 1990 ? year : undefined };
}

/** The college-football record an NFL record links to ("collegeAthlete" in ESPN's core API). */
async function linkedCollegeId(nflId: string): Promise<string | undefined> {
  const r = await fetchJson(`https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/athletes/${nflId}`);
  const body = r.text ?? "";
  return /collegeAthlete[^}]*?athletes\/(\d+)/.exec(body)?.[1];
}

function narrow(pool: Candidate[], position: string, school: string | undefined, bySubtitle: boolean): string[] {
  let ids = [...new Set(pool.map((c) => c.id))];
  if (ids.length <= 1) return ids;
  const byPos = pool.filter((c) => c.text.includes(position.toUpperCase()));
  const bySchool = (list: Candidate[]) => (bySubtitle ? list.filter((c) => schoolMatchesSubtitle(school, c.subtitle) !== false) : list);
  const narrowed = bySchool(byPos);
  ids = [...new Set((narrowed.length > 0 ? narrowed : byPos.length === 0 ? bySchool(pool) : byPos).map((c) => c.id))];
  if (ids.length > 1 && bySubtitle) {
    const exact = pool.filter((c) => schoolMatchesSubtitle(school, c.subtitle) === true && (byPos.length === 0 || byPos.includes(c)));
    const exactIds = [...new Set(exact.map((c) => c.id))];
    if (exactIds.length === 1) ids = exactIds;
  }
  return ids;
}

/**
 * Finds the ESPN record(s) to read college stats from. A college-football record
 * is preferred; otherwise (drafted players) the NFL record, whose Stats page has an
 * "NCAA - Football" view. An NFL record is only used if its listed college does not
 * contradict the prospect's school, so a same-named pro is never mistaken for him.
 */
export async function resolveCollegeAthlete(name: string, position: string, school?: string, draftClass?: string): Promise<ResolveResult> {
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
  if (candidates.length === 0) return { ok: false, outcome: "no-match", detail: `no football entry with this name. ESPN returned: ${seen.length ? [...new Set(seen)].join(" ;; ") : "no same-name entries at all"}` };

  const choices: AthleteChoice[] = [];
  const collegeIds = narrow(candidates.filter((c) => c.league === "23"), position, school, true);
  if (collegeIds.length === 1) choices.push({ espnId: collegeIds[0]!, league: "23" });

  const nflPool = candidates.filter((c) => c.league === "28");
  let nflIds = narrow(nflPool, position, school, false);
  if (nflIds.length > 0) {
    const verified: string[] = [];
    const wantYear = Number(draftClass);
    for (const id of nflIds) {
      const info = await nflRecordInfo(id);
      const collegeVerdict = schoolMatchesSubtitle(school, info.college);
      // A known school mismatch never passes. When the school can't be compared (names
      // we have no mapping for), the draft year has to agree with the prospect's class;
      // with a single record and no draft year on file, it is accepted as before.
      if (collegeVerdict === false) continue;
      if (collegeVerdict === null) {
        const yearAgrees = info.draftYear !== undefined && Number.isFinite(wantYear) && info.draftYear === wantYear;
        if (!yearAgrees && !(nflIds.length === 1 && info.draftYear === undefined)) continue;
      }
      verified.push(id);
    }
    nflIds = verified;
  }
  if (nflIds.length === 1) {
    // Retired players' college stats sit under a separate college record that the NFL record links to.
    const linked = await linkedCollegeId(nflIds[0]!);
    if (linked && !choices.some((c) => c.espnId === linked)) choices.push({ espnId: linked, league: "23" });
    choices.push({ espnId: nflIds[0]!, league: "28" });
  }

  if (choices.length === 0) {
    const n = new Set(candidates.map((c) => c.id)).size;
    return { ok: false, outcome: n > 1 ? "ambiguous" : "no-match", detail: n > 1 ? `${n} entries match and none could be tied to ${school ?? "the school"}` : `the only ESPN record does not match ${school ?? "the school"}` };
  }
  return { ok: true, choices };
}

const STATS_URLS = (id: string, league: "23" | "28") =>
  league === "23"
    ? [
        `https://site.web.api.espn.com/apis/common/v3/sports/football/college-football/athletes/${id}/stats`,
        `https://site.web.api.espn.com/apis/common/v3/sports/football/college-football/athletes/${id}/stats?region=us&lang=en&contentorigin=espn`,
      ]
    : [
        // The NFL record's Stats page has an "NCAA - Football" view; these ask for it directly.
        `https://site.web.api.espn.com/apis/common/v3/sports/football/nfl/athletes/${id}/stats?region=us&lang=en&contentorigin=espn&league=college-football`,
        `https://site.web.api.espn.com/apis/common/v3/sports/football/college-football/athletes/${id}/stats`,
        `https://site.web.api.espn.com/apis/common/v3/sports/football/nfl/athletes/${id}/stats?league=college-football`,
      ];

export interface FetchedStats {
  rows: CollegeSeasonRow[];
  source: string;
  /** Short note on what happened, for the admin diagnostics. */
  detail: string;
}

/** Fills `gp` on rows that lack it, from ESPN's per-season game log. Returns a note for diagnostics. */
async function fillGamesPlayed(choice: AthleteChoice, rows: CollegeSeasonRow[]): Promise<string> {
  const sport = choice.league === "28" ? "nfl" : "college-football";
  let filled = 0;
  let tried = 0;
  for (const row of rows) {
    if (row.gp !== undefined) continue;
    tried++;
    const r = await fetchJson(`https://site.web.api.espn.com/apis/common/v3/sports/football/${sport}/athletes/${choice.espnId}/gamelog?region=us&lang=en&contentorigin=espn&league=college-football&season=${row.season}`);
    if (r.status === 200 && r.json) {
      const gp = parseGamelogGames(r.json);
      if (gp !== undefined) { row.gp = gp; filled++; }
    }
    await sleep(GAP_MS);
  }
  return tried === 0 ? "gp present" : `gamelog gp ${filled}/${tried}`;
}

/** Fetches every college season for one ESPN athlete record. `lastCollegeSeason`
 *  caps NFL-record results so pro seasons can never be stored as college ones. */
export async function fetchCollegeStats(choice: AthleteChoice, seasonsHint: number[], lastCollegeSeason: number): Promise<FetchedStats> {
  const notes: string[] = [];
  const keep = (rows: CollegeSeasonRow[]) => rows.filter(hasProduction).filter((r) => choice.league === "23" || r.season <= lastCollegeSeason);
  for (const url of STATS_URLS(choice.espnId, choice.league)) {
    const r = await fetchJson(url);
    const tag = `${choice.league === "28" ? "nfl-record" : "college-record"} ${new URL(url).pathname.split("/").slice(-4, -2).join("/")}${url.includes("league=") ? "?league" : ""}`;
    if (r.status !== 200 || !r.json) { notes.push(`${tag} -> ${r.status}`); continue; }
    const rows = keep(parseAthleteStatsResponse(r.json));
    notes.push(`${tag} -> 200, ${rows.length} college season rows`);
    if (rows.length > 0) {
      notes.push(await fillGamesPlayed(choice, rows));
      return { rows, source: `espn-${choice.league === "28" ? "nfl" : "college"}-record`, detail: notes.join("; ") };
    }
  }
  // Fallback: ESPN's core API, one request per season.
  const rows: CollegeSeasonRow[] = [];
  for (const season of seasonsHint.filter((y) => y <= lastCollegeSeason)) {
    const r = await fetchJson(`https://sports.core.api.espn.com/v2/sports/football/leagues/college-football/seasons/${season}/types/2/athletes/${choice.espnId}/statistics/0`);
    if (r.status === 200 && r.json) {
      const row = parseCoreSeasonStats(r.json, season);
      if (row && hasProduction(row)) rows.push(row);
    }
    await sleep(GAP_MS);
  }
  notes.push(`core api -> ${rows.length} rows`);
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

/** College seasons a player can have: up to the year before his draft class. */
function seasonsFor(target: SweepTarget): { seasons: number[]; last: number } {
  const draft = Number(target.draftClass);
  const last = Number.isFinite(draft) && draft > 2000 ? draft - 1 : new Date().getFullYear();
  const seasons: number[] = [];
  for (let y = last - 6; y <= last; y++) seasons.push(y);
  return { seasons, last };
}

/** One player: resolve, fetch, store. Never throws. */
export async function sweepPlayer(target: SweepTarget): Promise<StatsOutcome> {
  try {
    const resolved = await resolveCollegeAthlete(target.name, target.position, target.school, target.draftClass);
    if (!resolved.ok) {
      await recordOutcome(target.id, null, resolved.outcome, resolved.detail);
      return resolved.outcome;
    }
    const { seasons, last } = seasonsFor(target);
    let fetched: FetchedStats | null = null;
    let used: AthleteChoice = resolved.choices[0]!;
    const notes: string[] = [];
    for (const choice of resolved.choices) {
      const got = await fetchCollegeStats(choice, seasons, last);
      notes.push(got.detail);
      if (got.rows.length > 0) { fetched = got; used = choice; break; }
    }
    if (!fetched) {
      await recordOutcome(target.id, used.espnId, "no-stats", notes.join(" | ").slice(0, 600));
      return "no-stats";
    }
    await saveStats(target.id, used.espnId, fetched);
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

/** A few examples per non-found outcome, with ESPN's reason, so misses can be diagnosed. */
export async function getSweepSamples(perOutcome = 12): Promise<{ player_id: string; outcome: string; detail: string | null; espn_id: string | null }[]> {
  try {
    await ensureStatsSchema();
    return await query<{ player_id: string; outcome: string; detail: string | null; espn_id: string | null }>(
      `SELECT player_id, outcome, detail, espn_id FROM (
         SELECT player_id, outcome, detail, espn_id, row_number() OVER (PARTITION BY outcome ORDER BY md5(player_id)) AS n
         FROM college_stats_sweep WHERE outcome <> 'found'
       ) t WHERE n <= $1 ORDER BY outcome, player_id`,
      [perOutcome]
    );
  } catch {
    return [];
  }
}

/** Diagnostics for one player without writing anything: what ESPN returns at each step. */
export async function probePlayer(target: SweepTarget): Promise<Record<string, unknown>> {
  const resolved = await resolveCollegeAthlete(target.name, target.position, target.school, target.draftClass);
  if (!resolved.ok) return { step: "resolve", ...resolved };
  const { seasons, last } = seasonsFor(target);
  const attempts: Record<string, unknown>[] = [];
  for (const choice of resolved.choices) {
    const urls = STATS_URLS(choice.espnId, choice.league);
    const first = await fetchJson(urls[0]!);
    let filters: string | undefined;
    try { filters = JSON.stringify((first.json as { filters?: unknown } | null)?.filters)?.slice(0, 800); } catch { /* none */ }
    const fetched = await fetchCollegeStats(choice, seasons, last);
    attempts.push({
      espnId: choice.espnId,
      record: choice.league === "28" ? "NFL record" : "college record",
      firstUrl: urls[0],
      firstStatus: first.status,
      filters,
      firstBodyStart: (first.text ?? "").slice(0, 900),
      parsed: fetched.rows,
      source: fetched.source,
      detail: fetched.detail,
    });
    if (fetched.rows.length > 0) break;
  }
  let extras: Record<string, unknown>[] | undefined;
  if (!attempts.some((a) => Array.isArray(a.parsed) && (a.parsed as unknown[]).length > 0)) {
    const id = resolved.choices[0]!.espnId;
    const urls = [
      `https://site.web.api.espn.com/apis/common/v3/sports/football/nfl/athletes/${id}/stats`,
      `https://site.web.api.espn.com/apis/common/v3/sports/football/nfl/athletes/${id}/gamelog?league=college-football&season=${last}`,
      `https://site.web.api.espn.com/apis/common/v3/sports/football/nfl/athletes/${id}/overview`,
      `https://site.web.api.espn.com/apis/common/v3/sports/football/nfl/athletes/${id}`,
      `https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/athletes/${id}`,
      `https://sports.core.api.espn.com/v2/sports/football/leagues/college-football/athletes/${id}`,
      `https://site.api.espn.com/apis/common/v3/sports/football/college-football/athletes/${id}/stats`,
      `https://site.web.api.espn.com/apis/common/v3/sports/football/nfl/athletes/${id}/stats?region=us&lang=en&contentorigin=espn&seasontype=2&league=college-football`,
      `https://site.web.api.espn.com/apis/common/v3/sports/football/college-football/athletes/${id}/stats?region=us&lang=en&contentorigin=espn&league=college-football`,
      `https://site.web.api.espn.com/apis/common/v3/sports/football/nfl/athletes/${id}/splits?league=college-football`,
      `https://cdn.espn.com/core/college-football/player/stats/_/id/${id}?xhr=1`,
      `https://cdn.espn.com/core/nfl/player/stats/_/id/${id}/league/college-football?xhr=1`,
      `https://www.espn.com/college-football/player/stats/_/id/${id}`,
      `https://www.espn.com/nfl/player/stats/_/id/${id}`,
    ];
    extras = [];
    for (const url of urls) {
      const r = await fetchJson(url);
      const body = r.text ?? "";
      extras.push({ collegeLink: /collegeAthlete[^}]*?athletes\/(\d+)/.exec(body)?.[1] ?? null, url: url.replace("https://", ""), status: r.status, length: body.length, hasStatsJson: /receptions|rushingYards|passingYards|"labels"/i.test(body), hasNcaa: /NCAA|college-football/i.test(body), bodyStart: body.slice(0, 200) });
    }
  }
  return { step: "stats", lastCollegeSeason: last, attempts, extras };
}
