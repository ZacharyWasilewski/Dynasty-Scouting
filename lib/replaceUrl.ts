/**
 * Update the address bar for in-page list state (filters, sort, search,
 * page, format) without a server round trip.
 *
 * `router.replace` re-requests the route's server payload on every call,
 * which on the Players page meant re-downloading and re-decoding the whole
 * prospect list for each filter tap or keystroke. These pages already do
 * all their filtering in the browser, so the URL only needs to record the
 * state. Next 14.2 syncs `useSearchParams` with native history updates, so
 * shared links and Back/Forward behave exactly as before.
 */
export function replaceUrl(url: string): void {
  if (typeof window === "undefined") return;
  if (url === window.location.pathname + window.location.search) return;
  // Pass null, not the current state: Next copies its own history fields in,
  // and skips its useSearchParams sync for state it recognises as its own.
  window.history.replaceState(null, "", url);
}
