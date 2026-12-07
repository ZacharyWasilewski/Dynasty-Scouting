// Remembers, for each in-site page, which page sent you there. The profile's
// Back link uses it to go back (restoring filters, page and scroll) instead of
// relying on document.referrer, which client-side navigation never updates.

const KEY = "dd-nav-from";
const MAX_ENTRIES = 60;

type FromMap = Record<string, string>;

function read(): FromMap {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as FromMap) : {};
  } catch {
    return {};
  }
}

/** Record that `toPath` (a pathname) was reached from `fromUrl` (pathname + search). */
export function recordInSiteNav(fromUrl: string, toPath: string): void {
  if (!toPath || fromUrl.split("?")[0] === toPath) return;
  try {
    const map = read();
    delete map[toPath];
    map[toPath] = fromUrl;
    const keys = Object.keys(map);
    for (const k of keys.slice(0, Math.max(0, keys.length - MAX_ENTRIES))) delete map[k];
    sessionStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    // sessionStorage unavailable
  }
}

/** The in-site URL that led to `path`, if this tab navigated there from another page on the site. */
export function inSiteFrom(path: string): string | undefined {
  return read()[path];
}

const POSITION_NAMES: Record<string, string> = { qb: "Quarterbacks", rb: "Running Backs", wr: "Wide Receivers", te: "Tight Ends" };

/** Short label for a Back link pointing at `url`. */
export function backLabelFor(url: string | undefined): string {
  if (!url) return "Back to Players";
  const path = url.split("?")[0] ?? "";
  if (path === "/players") return "Back to Players";
  if (path === "/") return "Back to Home";
  const cls = path.match(/^\/classes\/(\d{4})$/);
  if (cls) return `Back to ${cls[1]} Class`;
  if (path === "/classes") return "Back to Classes";
  const pos = path.match(/^\/positions\/(qb|rb|wr|te)$/);
  if (pos) return `Back to ${POSITION_NAMES[pos[1] ?? ""] ?? "Position"}`;
  if (path.startsWith("/compare")) return "Back to Compare";
  if (path === "/watchlist") return "Back to Watchlist";
  if (path.startsWith("/board")) return "Back to Big Board";
  if (path.startsWith("/mock-draft")) return "Back to Mock Draft";
  if (path === "/analytics") return "Back to Research";
  return "Back";
}
