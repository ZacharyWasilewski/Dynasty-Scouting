/**
 * Pure (no network, no database) pieces of the college stats feature: the row
 * shape, parsing of ESPN's stats responses, the per-position column layout and
 * career totals. Kept separate from lib/collegeStats.ts so it can be unit tested.
 */

export interface CollegeSeasonRow {
  season: number;
  /** ESPN team slug (e.g. "utsa-roadrunners") when known. */
  team?: string;
  teamId?: string;
  gp?: number;
  passCmp?: number;
  passAtt?: number;
  passYds?: number;
  passTd?: number;
  int?: number;
  rushAtt?: number;
  rushYds?: number;
  rushTd?: number;
  rec?: number;
  recYds?: number;
  recTd?: number;
}

type StatKey = Exclude<keyof CollegeSeasonRow, "season" | "team" | "teamId">;
type StatTable = Partial<Record<StatKey, number>>;

const num = (v: unknown): number | undefined => {
  if (typeof v === "number") return Number.isFinite(v) ? v : undefined;
  if (typeof v !== "string") return undefined;
  const cleaned = v.replace(/,/g, "").trim();
  if (cleaned === "" || cleaned === "--" || cleaned === "-") return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : undefined;
};

/** Stat-name aliases per ESPN category. Matching is case-insensitive on ESPN's
 *  machine names first, then on the short display labels. */
const FIELD_ALIASES: Record<"passing" | "rushing" | "receiving", Partial<Record<StatKey, string[]>>> = {
  passing: {
    gp: ["gamesplayed", "gp"],
    passCmp: ["completions", "cmp"],
    passAtt: ["passingattempts", "att"],
    passYds: ["passingyards", "yds"],
    passTd: ["passingtouchdowns", "td"],
    int: ["interceptions", "int"],
  },
  rushing: {
    gp: ["gamesplayed", "gp"],
    rushAtt: ["rushingattempts", "car", "att"],
    rushYds: ["rushingyards", "yds"],
    rushTd: ["rushingtouchdowns", "td"],
  },
  receiving: {
    gp: ["gamesplayed", "gp"],
    rec: ["receptions", "rec"],
    recYds: ["receivingyards", "yds"],
    recTd: ["receivingtouchdowns", "td"],
  },
};

function categoryOf(name: string): "passing" | "rushing" | "receiving" | null {
  const n = name.toLowerCase();
  if (n.includes("pass")) return "passing";
  if (n.includes("rush")) return "rushing";
  if (n.includes("receiv")) return "receiving";
  return null;
}

function pickFields(category: "passing" | "rushing" | "receiving", names: string[], labels: string[], values: unknown[]): StatTable {
  const out: StatTable = {};
  const lowerNames = names.map((n) => String(n).toLowerCase());
  const lowerLabels = labels.map((l) => String(l).toLowerCase());
  for (const [field, aliases] of Object.entries(FIELD_ALIASES[category]) as [StatKey, string[]][]) {
    let idx = -1;
    for (const a of aliases) {
      idx = lowerNames.indexOf(a);
      if (idx !== -1) break;
    }
    if (idx === -1) {
      for (const a of aliases) {
        idx = lowerLabels.indexOf(a);
        if (idx !== -1) break;
      }
    }
    if (idx === -1) continue;
    const v = num(values[idx]);
    if (v !== undefined) out[field] = v;
  }
  return out;
}

function slugOf(x: unknown): string | undefined {
  return typeof x === "string" && x ? x : undefined;
}

/**
 * Parses ESPN's "athlete stats" response (site.web.api.espn.com .../athletes/{id}/stats):
 * `categories[]`, each with `names[]`/`labels[]` and `statistics[]` (one entry per
 * season and team, `stats[]` aligned with names). Returns one row per season and team.
 */
export function parseAthleteStatsResponse(json: unknown): CollegeSeasonRow[] {
  const root = json as { categories?: unknown } | null;
  if (!root || !Array.isArray(root.categories)) return [];
  const rows = new Map<string, CollegeSeasonRow>();
  for (const raw of root.categories) {
    const c = raw as { name?: string; displayName?: string; names?: string[]; labels?: string[]; statistics?: unknown[] };
    const category = categoryOf(`${c.name ?? ""} ${c.displayName ?? ""}`);
    if (!category || !Array.isArray(c.statistics)) continue;
    const names = Array.isArray(c.names) ? c.names : [];
    const labels = Array.isArray(c.labels) ? c.labels : [];
    for (const s of c.statistics) {
      const entry = s as { season?: { year?: number; displayName?: string } | number | string; teamId?: string | number; teamSlug?: string; stats?: unknown[] };
      const seasonRaw = typeof entry.season === "object" && entry.season !== null ? (entry.season.year ?? entry.season.displayName) : entry.season;
      const season = num(seasonRaw);
      if (season === undefined || !Array.isArray(entry.stats)) continue;
      const teamId = entry.teamId !== undefined ? String(entry.teamId) : undefined;
      const key = `${season}|${teamId ?? entry.teamSlug ?? ""}`;
      const row = rows.get(key) ?? { season, team: slugOf(entry.teamSlug), teamId };
      const fields = pickFields(category, names, labels, entry.stats);
      // Every category reports games played; keep the largest so a partial count never wins.
      const gp = Math.max(row.gp ?? 0, fields.gp ?? 0);
      Object.assign(row, fields, gp > 0 ? { gp } : {});
      rows.set(key, row);
    }
  }
  return dropSeasonTotalRows([...rows.values()]).sort((a, b) => a.season - b.season);
}

/** ESPN adds a "2017 Totals" roll-up row beside the per-school rows of a season. Showing it
 *  lists the season twice and double-counts it in career totals, so it is dropped whenever a
 *  real school row exists for that season. */
export function dropSeasonTotalRows(rows: CollegeSeasonRow[]): CollegeSeasonRow[] {
  const isTotal = (r: CollegeSeasonRow) => r.teamId === undefined && /total/i.test(r.team ?? "");
  return rows.filter((r) => !isTotal(r) || !rows.some((o) => o !== r && o.season === r.season && !isTotal(o)));
}

/**
 * Parses ESPN core API season statistics (`splits.categories[].stats[]` of
 * `{ name, value }`) for one season. Used when the athlete stats endpoint has nothing.
 */
export function parseCoreSeasonStats(json: unknown, season: number): CollegeSeasonRow | null {
  const cats = (json as { splits?: { categories?: unknown[] } } | null)?.splits?.categories;
  if (!Array.isArray(cats)) return null;
  const row: CollegeSeasonRow = { season };
  let any = false;
  for (const raw of cats) {
    const c = raw as { name?: string; stats?: { name?: string; value?: unknown }[] };
    const category = categoryOf(c.name ?? "");
    const isGeneral = (c.name ?? "").toLowerCase() === "general";
    if ((!category && !isGeneral) || !Array.isArray(c.stats)) continue;
    const names = c.stats.map((s) => s.name ?? "");
    const values = c.stats.map((s) => s.value);
    const fields = pickFields(category ?? "passing", names, [], values);
    if (isGeneral) {
      if (fields.gp !== undefined) { row.gp = fields.gp; any = true; }
      continue;
    }
    const { gp, ...rest } = fields;
    if (gp !== undefined && (row.gp ?? 0) < gp) row.gp = gp;
    Object.assign(row, rest);
    if (Object.keys(rest).length) any = true;
  }
  return any ? row : null;
}

/**
 * Games played from ESPN's game log for one season: the number of distinct games
 * in which the player has a stat line. ESPN's college stats carry no GP column, so
 * this is the best available count (a game where he played without recording a stat
 * would be missed).
 */
export function parseGamelogGames(json: unknown): number | undefined {
  const root = json as { events?: Record<string, unknown>; seasonTypes?: { categories?: { events?: { eventId?: string | number }[] }[] }[] } | null;
  if (!root) return undefined;
  const ids = new Set<string>();
  for (const st of root.seasonTypes ?? []) {
    for (const cat of st.categories ?? []) {
      for (const ev of cat.events ?? []) {
        if (ev.eventId !== undefined) ids.add(String(ev.eventId));
      }
    }
  }
  if (ids.size === 0 && root.events && typeof root.events === "object") {
    for (const k of Object.keys(root.events)) ids.add(k);
  }
  return ids.size > 0 ? ids.size : undefined;
}

/* ---------------------------- display layout ---------------------------- */

export type StatsPosition = "QB" | "RB" | "WR" | "TE";

export interface StatColumn {
  key: string;
  label: string;
  /** First column of the rushing/receiving group: draws the divider. */
  groupStart?: boolean;
  value: (r: CollegeTotals) => number | undefined;
  format: (v: number) => string;
}

/** A season row, or the career total, with derived values available. */
export type CollegeTotals = CollegeSeasonRow;

const int = (v: number) => Math.round(v).toLocaleString("en-US");
const dec1 = (v: number) => v.toFixed(1);
const pct = (v: number) => `${v.toFixed(1)}%`;
const ratio = (a?: number, b?: number): number | undefined => (a !== undefined && b !== undefined && b > 0 ? a / b : undefined);

const GP: StatColumn = { key: "gp", label: "GP", value: (r) => r.gp, format: int };

export const STATS_COLUMNS: Record<StatsPosition, StatColumn[]> = {
  QB: [
    GP,
    { key: "passYds", label: "Pass Yds", groupStart: true, value: (r) => r.passYds, format: int },
    { key: "passTd", label: "Pass TD", value: (r) => r.passTd, format: int },
    { key: "int", label: "INT", value: (r) => r.int, format: int },
    { key: "cmpPct", label: "CMP%", value: (r) => { const v = ratio(r.passCmp, r.passAtt); return v === undefined ? undefined : v * 100; }, format: pct },
    { key: "rushYds", label: "Rush Yds", groupStart: true, value: (r) => r.rushYds, format: int },
    { key: "rushTd", label: "Rush TD", value: (r) => r.rushTd, format: int },
  ],
  RB: [
    GP,
    { key: "rushAtt", label: "Att", groupStart: true, value: (r) => r.rushAtt, format: int },
    { key: "rushYds", label: "Rush Yds", value: (r) => r.rushYds, format: int },
    { key: "ypc", label: "YPC", value: (r) => ratio(r.rushYds, r.rushAtt), format: dec1 },
    { key: "rushTd", label: "Rush TD", value: (r) => r.rushTd, format: int },
    { key: "rec", label: "Rec", groupStart: true, value: (r) => r.rec, format: int },
    { key: "recYds", label: "Rec Yds", value: (r) => r.recYds, format: int },
    { key: "recTd", label: "Rec TD", value: (r) => r.recTd, format: int },
  ],
  WR: [
    GP,
    { key: "rec", label: "Rec", groupStart: true, value: (r) => r.rec, format: int },
    { key: "recYds", label: "Rec Yds", value: (r) => r.recYds, format: int },
    { key: "recTd", label: "Rec TD", value: (r) => r.recTd, format: int },
    { key: "rushAtt", label: "Rush Att", groupStart: true, value: (r) => r.rushAtt, format: int },
    { key: "rushYds", label: "Rush Yds", value: (r) => r.rushYds, format: int },
    { key: "rushTd", label: "Rush TD", value: (r) => r.rushTd, format: int },
  ],
  TE: [
    GP,
    { key: "rec", label: "Rec", groupStart: true, value: (r) => r.rec, format: int },
    { key: "recYds", label: "Rec Yds", value: (r) => r.recYds, format: int },
    { key: "recTd", label: "Rec TD", value: (r) => r.recTd, format: int },
    { key: "rushAtt", label: "Rush Att", groupStart: true, value: (r) => r.rushAtt, format: int },
    { key: "rushYds", label: "Rush Yds", value: (r) => r.rushYds, format: int },
    { key: "rushTd", label: "Rush TD", value: (r) => r.rushTd, format: int },
  ],
};

/** Maps a prospect position to the stat layout, or null when no layout applies. */
export function statsPositionFor(position: string | undefined): StatsPosition | null {
  if (position === "QB" || position === "RB" || position === "WR" || position === "TE") return position;
  if (position === "FB") return "RB";
  return null;
}

const SUM_KEYS: StatKey[] = ["gp", "passCmp", "passAtt", "passYds", "passTd", "int", "rushAtt", "rushYds", "rushTd", "rec", "recYds", "recTd"];

/** Career totals: a field is summed over the seasons that report it, and stays
 *  undefined (shown as a dash) if no season reports it. */
export function careerTotals(rows: CollegeSeasonRow[]): CollegeTotals {
  const total: CollegeTotals = { season: 0 };
  for (const key of SUM_KEYS) {
    let sum = 0;
    let seen = false;
    for (const r of rows) {
      const v = r[key];
      if (v !== undefined) { sum += v; seen = true; }
    }
    if (seen) total[key] = sum;
  }
  return total;
}

/** Drops seasons with no recorded production at all (ESPN lists empty seasons for redshirts). */
export function hasProduction(r: CollegeSeasonRow): boolean {
  return SUM_KEYS.some((k) => k !== "gp" && (r[k] ?? 0) > 0) || (r.gp ?? 0) > 0;
}
