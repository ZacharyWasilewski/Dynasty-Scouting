import { SCHOOL_NAMES, schoolMatchesSubtitle } from "@/lib/schoolNames";

/**
 * School logos by ESPN team search. lib/collegePhotos.ts builds its team list
 * from ESPN's teams endpoint, which answers Railway with 403, so only schools
 * with a hard-coded id (e.g. Boise State) got a logo. ESPN's search endpoint
 * does work from the server, so for every school still missing a logo this
 * searches by school name, keeps only college-football teams whose name
 * matches, and builds the standard logo URL from the team id.
 * Best-effort and non-blocking: a render only reads what is already cached.
 */

const TTL_HIT_MS = 7 * 24 * 60 * 60 * 1000;
const TTL_MISS_MS = 60 * 60 * 1000;
const TIMEOUT_MS = 6000;
const CONCURRENCY = 4;

const cache = new Map<string, { url: string | null; expires: number }>();
let inFlight: Promise<void> | null = null;

type Item = { uid?: string; displayName?: string; name?: string; shortDisplayName?: string };

function collect(json: unknown): Item[] {
  const out: Item[] = [];
  const root = json as { items?: unknown; results?: unknown } | null;
  if (Array.isArray(root?.items)) out.push(...(root.items as Item[]));
  if (Array.isArray(root?.results)) {
    for (const r of root.results as { contents?: unknown }[]) if (Array.isArray(r?.contents)) out.push(...(r.contents as Item[]));
  }
  return out;
}

async function get(url: string): Promise<Response | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { signal: controller.signal, cache: "no-store" });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Pure: pick the college-football team id whose name matches the school, or undefined if none/ambiguous. */
export function pickTeamId(abbreviation: string, items: Item[]): string | undefined {
  const ids = new Set<string>();
  for (const item of items) {
    const m = /~l:23~t:(\d+)/.exec(String(item.uid ?? ""));
    if (!m) continue;
    const name = item.displayName ?? item.name ?? item.shortDisplayName;
    if (schoolMatchesSubtitle(abbreviation, name) === true) ids.add(m[1] as string);
  }
  return ids.size === 1 ? [...ids][0] : undefined;
}

async function resolveLogo(abbreviation: string): Promise<string | null> {
  const name = SCHOOL_NAMES[abbreviation];
  if (!name) return null;
  // The plain-name searches resolved 123/128 schools; the football-qualified ones are only a fallback
  // for the stragglers, tried last so they never crowd out (or rate-limit) the first two.
  const mk = (term: string, limit: number) => {
    const q = encodeURIComponent(term);
    return [
      `https://site.web.api.espn.com/apis/search/v2?region=us&lang=en&query=${q}&limit=${limit}&mode=prefix&page=1`,
      `https://site.web.api.espn.com/apis/common/v3/search?query=${q}&limit=${limit}&type=team&sport=football`,
    ];
  };
  const urls = [...mk(name, 10), ...mk(`${name} football`, 25)];
  for (const url of urls) {
    const res = await get(url);
    if (!res || !res.ok) continue;
    let json: unknown;
    try {
      json = await res.json();
    } catch {
      continue;
    }
    const id = pickTeamId(abbreviation, collect(json));
    if (!id) continue;
    const logo = `https://a.espncdn.com/i/teamlogos/ncaa/500/${id}.png`;
    const img = await get(logo);
    if (img) void img.body?.cancel();
    if (img && img.ok) return logo;
  }
  return null;
}

async function fill(todo: string[]): Promise<void> {
  let hit = 0;
  const missed: string[] = [];
  for (let i = 0; i < todo.length; i += CONCURRENCY) {
    await Promise.all(
      todo.slice(i, i + CONCURRENCY).map(async (abbr) => {
        let url: string | null = null;
        try {
          url = await resolveLogo(abbr);
        } catch {
          url = null;
        }
        if (url) hit++;
        else missed.push(abbr);
        cache.set(abbr, { url, expires: Date.now() + (url ? TTL_HIT_MS : TTL_MISS_MS) });
      })
    );
  }
  // One slower retry for anything that missed (often a timeout or throttle, not a real miss).
  for (const abbr of [...missed]) {
    let url: string | null = null;
    try {
      url = await resolveLogo(abbr);
    } catch {
      url = null;
    }
    if (url) {
      hit++;
      missed.splice(missed.indexOf(abbr), 1);
      cache.set(abbr, { url, expires: Date.now() + TTL_HIT_MS });
    }
  }
  console.error(`[espn-school-logos] lookup pass done: ${hit}/${todo.length} schools resolved${missed.length ? `; unresolved: ${missed.join(", ")}` : ""}`);
}

/** Cached logos (uppercase abbreviation -> URL) for `schools`; starts a background lookup for the rest. */
export function getEspnSchoolLogosIfReady(schools: string[]): Map<string, string> {
  const now = Date.now();
  const out = new Map<string, string>();
  const todo: string[] = [];
  for (const raw of new Set(schools)) {
    const abbr = raw?.toUpperCase();
    if (!abbr || !SCHOOL_NAMES[abbr]) continue;
    const e = cache.get(abbr);
    if (e && e.expires > now) {
      if (e.url) out.set(abbr, e.url);
    } else todo.push(abbr);
  }
  if (todo.length > 0 && !inFlight) {
    inFlight = fill(todo).finally(() => {
      inFlight = null;
    });
  }
  return out;
}
