/**
 * Next.js prefetches every <Link> that scrolls into view. For most pages
 * that is cheap, but the Players list, class pages and position pages carry
 * the whole ranked dataset (a /players prefetch was ~250 KB gzipped / 1.7 MB
 * decoded). Links to those pages sit in the navbar, tab bar and footer of
 * every page, so a phone viewing one profile downloaded the full list in the
 * background. Those routes load on click instead (their loading skeletons
 * show immediately); every other route keeps Next's default prefetching.
 */
export function routePrefetch(href: string | null | undefined): false | undefined {
  if (!href) return undefined;
  const path = (href.split(/[?#]/)[0] ?? "").replace(/\/+$/, "");
  if (path === "/players") return false;
  if (/^\/classes\/\d{4}$/.test(path)) return false;
  if (/^\/positions\/[a-z]+$/i.test(path)) return false;
  return undefined;
}
