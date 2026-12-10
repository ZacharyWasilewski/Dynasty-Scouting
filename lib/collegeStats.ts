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

interface Candidate { id: string; league: "23" | "28"; text: string; subtitle: string; fuzzy?: boolean }

/** Lowercase letters only, accents and generational suffixes dropped ("D'Andre Swift Jr." -> "dandreswift"). */
function squash(name: string): string {
  return name
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(jr|sr|ii|iii|iv|v)\b\.?\s*$/i, "")
    .replace(/[^a-z]/g, "");
}

/** True when the two strings differ by at most one inserted, deleted or changed letter. */
function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : b.slice(i + 1) === a.slice(i);
}

/** Same last name and first names that are short forms of each other (Dan/Daniel, Matt/Matthew, Walt/Walter). */
function sameLastNickFirst(a: string, b: string): boolean {
  const parts = (n: string) => n.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+(jr|sr|ii|iii|iv|v)\.?$/i, "").replace(/[.']/g, "").trim().split(/\s+/);
  const pa = parts(a), pb = parts(b);
  if (pa.length < 2 || pb.length < 2) return false;
  const la = pa.slice(1).join("").replace(/[^a-z]/g, ""), lb = pb.slice(1).join("").replace(/[^a-z]/g, "");
  if (!(la === lb || withinOneEdit(la, lb))) return false;
  const fa = pa[0]!.replace(/[^a-z]/g, ""), fb = pb[0]!.replace(/[^a-z]/g, "");
  const [short, long] = fa.length <= fb.length ? [fa, fb] : [fb, fa];
  return short.length >= 3 && long.startsWith(short);
}

function searchUrls(name: string, limit = 10): string[] {
  const q = encodeURIComponent(name);
  return [
    `https://site.web.api.espn.com/apis/search/v2?region=us&lang=en&query=${q}&limit=${limit}&mode=prefix&page=1`,
    `https://site.web.api.espn.com/apis/common/v3/search?query=${q}&limit=${limit}&type=player&sport=football`,
  ];
}

/** Query spellings to try, in order: as given, punctuation/suffix stripped, last name alone. */
function searchVariants(name: string): { query: string; limit: number }[] {
  const plain = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[.'’]/g, "").replace(/\s+(jr|sr|ii|iii|iv|v)\.?$/i, "").trim();
  const last = plain.split(/\s+/).slice(-1)[0] ?? "";
  const out = [{ query: name, limit: 10 }];
  if (plain && plain !== name) out.push({ query: plain, limit: 25 });
  if (last.length >= 4) out.push({ query: last, limit: 25 });
  // Hyphenated surnames are often indexed under one half ("Valdes-Scantling", "Miller-Hines").
  for (const half of last.split("-")) {
    if (last.includes("-") && half.length >= 4) out.push({ query: half, limit: 25 });
  }
  return out;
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

function collegeCandidates(json: unknown, key: string, fuzzyTarget = ""): Candidate[] {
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
    if (!display) continue;
    const exact = matchKey(display) === key;
    // Near-misses (one letter off, or suffix/punctuation differences) are kept but flagged;
    // they only count when no exact name exists and they pass strict verification.
    const fuzzy = !exact && squash(display).length >= 6 && (withinOneEdit(squash(display), squash(fuzzyTarget)) || sameLastNickFirst(display, fuzzyTarget));
    if (!exact && !fuzzy) continue;
    if (item.sport && item.sport !== "football") continue;
    const uid = String(item.uid ?? "");
    const id = /~a:(\d+)/.exec(uid)?.[1];
    // College-football records (23) carry college stats directly. A drafted player's
    // college stats live under his NFL record (28), so those are accepted too (verified later).
    const league = /~l:(\d+)/.exec(uid)?.[1];
    if (!id || (league !== "23" && league !== "28")) continue;
    out.push({ id, league, text: `${item.position ?? ""} ${item.subtitle ?? ""} ${item.description ?? ""}`.toUpperCase(), subtitle: String(item.subtitle ?? ""), ...(fuzzy ? { fuzzy: true } : {}) });
  }
  return out;
}

export interface AthleteChoice { espnId: string; league: "23" | "28" }

export type ResolveResult =
  | { ok: true; choices: AthleteChoice[]; pool?: Candidate[] }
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
  const found = new Map<string, Candidate>();
  const seen: string[] = [];
  const variants = searchVariants(name);
  for (let v = 0; v < variants.length; v++) {
    const { query: q, limit } = variants[v]!;
    for (const url of searchUrls(q, limit)) {
      const r = await fetchJson(url);
      if (r.status !== 200 || !r.json) continue;
      anyOk = true;
      seen.push(...describeEntries(r.json, key));
      for (const c of collegeCandidates(r.json, key, name)) {
        const prev = found.get(`${c.league}:${c.id}`);
        if (!prev || (prev.fuzzy && !c.fuzzy)) found.set(`${c.league}:${c.id}`, c);
      }
      // The first spelling that yields exact candidates ends the search, as before.
      if ([...found.values()].some((c) => !c.fuzzy)) break;
    }
    if ([...found.values()].some((c) => !c.fuzzy)) break;
  }
  if (!anyOk) return { ok: false, outcome: "error", detail: "ESPN search unreachable" };
  const all = [...found.values()];
  const exactOnly = all.filter((c) => !c.fuzzy);
  const usingFuzzy = exactOnly.length === 0;
  const candidates = usingFuzzy ? all : exactOnly;
  if (candidates.length === 0) return { ok: false, outcome: "no-match", detail: `no football entry with this name. ESPN returned: ${seen.length ? [...new Set(seen)].join(" ;; ") : "no same-name entries at all"}` };

  const choices: AthleteChoice[] = [];
  const collegePool = candidates.filter((c) => c.league === "23" && (!usingFuzzy || schoolMatchesSubtitle(school, c.subtitle) === true));
  const collegeIds = narrow(collegePool, position, school, true);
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
      // ESPN lists only a transfer's last school (Green-Beckham: Oklahoma, stats at Missouri), so a
      // school mismatch is overridden when the draft year matches exactly for an exact-name record.
      const transferOk = collegeVerdict === false && !usingFuzzy && info.draftYear !== undefined && info.draftYear === wantYear;
      if (collegeVerdict === false && !transferOk) continue;
      // A near-miss name must be confirmed by the school or the draft year, never by default.
      if (usingFuzzy && collegeVerdict !== true && !(info.draftYear !== undefined && info.draftYear === wantYear)) continue;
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

  if (choices.length === 0 && !usingFuzzy) {
    // Last resort for same-name players: the one whose college stats end the year before his
    // draft class, in his position's kind of production, is him.
    const picked = await pickByStats(candidates, position, draftClass);
    if (picked) choices.push(...picked);
  }

  if (choices.length === 0) {
    const n = new Set(candidates.map((c) => c.id)).size;
    return { ok: false, outcome: n > 1 ? "ambiguous" : "no-match", detail: n > 1 ? `${n} entries match and none could be tied to ${school ?? "the school"}: ${candidates.slice(0, 6).map((c) => `${c.league === "28" ? "nfl" : "cfb"} ${c.id} ${c.subtitle || c.text.trim()}`).join(" ;; ")}` : `the only ESPN record does not match ${school ?? "the school"}` };
  }
  return { ok: true, choices, pool: candidates };
}

/** Does a season's production fit the position (QB passes, RB rushes, WR/TE catches)? */
function fitsPosition(row: CollegeSeasonRow, position: string): boolean {
  const pos = position.toUpperCase();
  if (pos === "QB") return (row.passYds ?? 0) > 0;
  if (pos === "RB" || pos === "FB") return (row.rushAtt ?? 0) > 0;
  if (pos === "WR" || pos === "TE") return (row.rec ?? 0) > 0;
  return true;
}

/**
 * Breaks a tie between same-name ESPN records by their actual college stats: only a record whose
 * last college season is draftClass-1 and whose numbers fit the position qualifies. Exactly one
 * must qualify, otherwise nothing is guessed.
 */
async function pickByStats(candidates: Candidate[], position: string, draftClass?: string, exclude: string[] = []): Promise<AthleteChoice[] | null> {
  const lastSeason = Number(draftClass) - 1;
  if (!Number.isFinite(lastSeason)) return null;
  const targets = new Map<string, AthleteChoice>();
  for (const c of candidates) {
    if (targets.size >= 10) break;
    if (c.league === "23") targets.set(`23:${c.id}`, { espnId: c.id, league: "23" });
    else {
      const linked = await linkedCollegeId(c.id);
      // Current pros share one record for college and NFL; read its college view directly.
      if (linked) targets.set(`23:${linked}`, { espnId: linked, league: "23" });
      else targets.set(`28:${c.id}`, { espnId: c.id, league: "28" });
    }
  }
  const passing: AthleteChoice[] = [];
  for (const choice of targets.values()) {
    if (exclude.includes(choice.espnId)) continue;
    for (const url of STATS_URLS(choice.espnId, choice.league)) {
      const r = await fetchJson(url);
      if (r.status !== 200 || !r.json) continue;
      // Pro seasons on an NFL record are not college seasons.
      const rows = parseAthleteStatsResponse(r.json).filter(hasProduction).filter((x) => choice.league === "23" || x.season <= lastSeason);
      if (rows.length === 0) continue;
      const last = Math.max(...rows.map((x) => x.season));
      // Allow a short gap: dismissed, injured or redshirted players' last stats can be a year or two before the draft.
      if (last <= lastSeason && last >= lastSeason - 2 && rows.some((x) => x.season === last && fitsPosition(x, position))) passing.push(choice);
      break;
    }
    await sleep(GAP_MS);
  }
  return passing.length === 1 ? passing : null;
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

/**
 * Can these college seasons belong to a prospect of this draft class? His last season must come
 * before the class and no more than two years before it (the same gap pickByStats allows for
 * injured, dismissed or redshirted players). For classes still years away, "before the class" is
 * measured from the latest season played so far. A same-name record from another era fails
 * (a 2018 Zach Evans for the 2023 class), so it is never stored as the prospect's stats.
 */
export function seasonsFitClass(seasons: number[], draftClass?: string, now: Date = new Date()): boolean {
  const draft = Number(draftClass);
  if (!Number.isFinite(draft) || draft < 2000 || seasons.length === 0) return true;
  const lastAllowed = draft - 1;
  const latestPlayed = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
  const last = Math.max(...seasons);
  return last <= lastAllowed && last >= Math.min(lastAllowed, latestPlayed) - 2;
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
    let rejected = false;
    const fits = (got: FetchedStats, choice: AthleteChoice) => {
      if (seasonsFitClass(got.rows.map((r) => r.season), target.draftClass)) return true;
      rejected = true;
      notes.push(`${choice.espnId} rejected: seasons ${[...new Set(got.rows.map((r) => r.season))].join(",")} don't fit class ${target.draftClass}`);
      return false;
    };
    for (const choice of resolved.choices) {
      const got = await fetchCollegeStats(choice, seasons, last);
      notes.push(got.detail);
      if (got.rows.length > 0 && fits(got, choice)) { fetched = got; used = choice; break; }
    }
    if (!fetched && resolved.pool && resolved.pool.length > 1) {
      // The record we picked had no stats; another same-name record may be the right player.
      const alt = await pickByStats(resolved.pool, target.position, target.draftClass, resolved.choices.map((c) => c.espnId));
      for (const choice of alt ?? []) {
        const got = await fetchCollegeStats(choice, seasons, last);
        notes.push(`alt ${got.detail}`);
        if (got.rows.length > 0 && fits(got, choice)) { fetched = got; used = choice; break; }
      }
    }
    if (!fetched) {
      // Stats stored earlier from a record now known to be someone else's must not stay on his profile.
      if (rejected) await query(`DELETE FROM college_stats WHERE player_id = $1`, [target.id]);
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
 * Starts a background sweep and returns immediately. Players who already have
 * stats are skipped unless `force`; everyone else (no-stats, no-match, ambiguous,
 * errors) is retried, so a lookup fix or an interrupted run is picked up by just
 * starting again.
 */
export async function startSweep(targets: SweepTarget[], options: { force?: boolean } = {}): Promise<{ started: boolean; reason?: string; queued: number }> {
  if (state.running) return { started: false, reason: "A sweep is already running.", queued: 0 };
  await ensureStatsSchema();
  const done = new Set<string>();
  if (!options.force) {
    const res = await query<{ player_id: string }>(`SELECT player_id FROM college_stats_sweep WHERE outcome = 'found'`);
    for (const r of res) done.add(r.player_id);
    // Players whose stored seasons can't be theirs (a same-name player from another era) are redone.
    const stored = await query<{ player_id: string; last: number }>(`SELECT player_id, max(season)::int AS last FROM college_stats GROUP BY player_id`);
    const lastById = new Map(stored.map((r) => [r.player_id, Number(r.last)]));
    for (const t of targets) {
      const lastSeason = lastById.get(t.id);
      if (done.has(t.id) && lastSeason !== undefined && !seasonsFitClass([lastSeason], t.draftClass)) done.delete(t.id);
    }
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
