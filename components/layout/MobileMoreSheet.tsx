"use client";

import { DialogSurface } from "@/components/ui/DialogSurface";
import { useState } from "react";
import { useFormatQuery, withFormatParam } from "@/lib/useFormatQuery";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import {
  X,
  Layers,
  ListOrdered,
  GitCompareArrows,
  BarChart3,
  LayoutGrid,
  Bookmark,
  Link2,
  LogOut,
  LogIn,
  UserPlus,
  BookOpen,
  Info,
  Target,
} from "@/components/ui/SiteIcons";
import { useAuth } from "@/components/auth/AuthProvider";
import { useWatchlist } from "@/components/watchlist/WatchlistProvider";
import { routePrefetch } from "@/lib/prefetchPolicy";

const TOOL_LINKS = [
  { label: "Player Comparison", href: "/compare", icon: GitCompareArrows },
  { label: "Big Board", href: "/board", icon: Target },
  { label: "Team Sync", href: "/team-sync", icon: Link2 },
];
// Big Board was already here on mobile — the desktop dropdown built
// separately (components/layout/Navbar.tsx) omitted it, so the same
// feature was one tap away on mobile and unreachable from the primary
// desktop nav (only findable via the account menu). Fixed on the
// desktop side to match, rather than removing it here.
//
// Mock Draft removed from this list — it's one of the bottom tab
// bar's five always-visible destinations, so it was reachable two
// ways at once for no reason. Same logic removed Players from its
// own former "Database" section below (also a tab bar destination);
// Classes moved into Research instead of being left alone in a
// section that would otherwise have had exactly one item.

// Same grouping as the desktop nav: Database (Players, Classes), Tools, Research.
const DATABASE_LINKS = [
  { label: "Players", href: "/players", icon: ListOrdered },
  { label: "Classes", href: "/classes", icon: Layers },
];

const MODEL_LINKS = [
  { label: "Analytics", href: "/analytics", icon: BarChart3 },
  { label: "Methodology", href: "/methodology", icon: BookOpen },
  // Was BookOpen here too — the same icon for two different concepts
  // right next to each other. Desktop already used Info for this one;
  // matched here instead of the other way around, since a shared icon
  // for two distinct items is the actual inconsistency to fix.
  { label: "Glossary", href: "/glossary", icon: Info },
];

export function MobileMoreSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const formatQuery = useFormatQuery();
  const { user, logout, loading: authLoading, error: authError, refresh } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const { count } = useWatchlist();
  const pathname = usePathname() ?? "";
  // Marks the page you're on, since pages reached from this sheet have no
  // highlighted tab of their own.
  const here = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  if (!open) return null;

  // Same deferred-close reasoning as ProfileMenu.tsx — closing
  // synchronously in the same click Next.js's <Link> is still
  // processing to navigate can eat the tap on some mobile browsers.
  function handleLinkClick() {
    setTimeout(onClose, 0);
  }

  return (
    <DialogSurface onClose={() => onClose()} aria-label="More navigation"  className="fixed inset-0 z-[100] lg:hidden">
      <button
        aria-label="Close menu"
        onClick={onClose}
        className="absolute inset-0 animate-fade-in bg-void/80 backdrop-blur-sm"
      />
      <div
        className="animate-slide-up absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto border-t border-border-strong bg-surface [animation-duration:200ms]"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="sticky top-0 flex items-center justify-between border-b border-border bg-surface px-4 py-3">
          <span className="font-headline text-sm uppercase text-ink-tertiary">Menu</span>
          <button onClick={onClose} aria-label="Close" className="p-1 text-ink-tertiary hover:text-ink">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Put the repeat-use destinations ahead of the site map. A signed-in
            user opening this sheet is much more likely to want their saved
            work than a second copy of a destination already in the tab bar. */}
        {!authLoading && user && (
          <div className="border-b border-border bg-surface-raised/35 p-3">
            <p className="truncate px-1 pb-2 font-mono text-[11px] text-ink-tertiary" title={user.email}>{user.email}</p>
            <div className="grid grid-cols-2 gap-2">
              <Link
                href="/my-stuff"
                onClick={handleLinkClick}
                aria-current={here("/my-stuff") ? "page" : undefined}
                className={cn("flex min-h-12 items-center gap-2 border border-border bg-surface px-3 text-sm font-semibold text-ink transition-colors hover:border-accent/40", here("/my-stuff") && "border-accent/60 bg-accent/10")}
              >
                <LayoutGrid className="h-4 w-4 text-accent" strokeWidth={1.75} />
                My Stuff
              </Link>
              <Link
                href="/watchlist"
                onClick={handleLinkClick}
                aria-current={here("/watchlist") ? "page" : undefined}
                className={cn("flex min-h-12 items-center justify-between gap-2 border border-border bg-surface px-3 text-sm font-semibold text-ink transition-colors hover:border-accent/40", here("/watchlist") && "border-accent/60 bg-accent/10")}
              >
                <span className="flex items-center gap-2"><Bookmark className="h-4 w-4 text-accent" strokeWidth={1.75} />Watchlist</span>
                {count > 0 && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 font-mono text-[11px] text-white">{count}</span>}
              </Link>
            </div>
          </div>
        )}

        <div className="border-b border-border py-2">
          <p className="px-4 py-2 text-[11px] text-ink-tertiary">Database</p>
          {DATABASE_LINKS.map((link) => (
            <Link
              key={link.label}
              href={withFormatParam(link.href, formatQuery)} prefetch={routePrefetch(withFormatParam(link.href, formatQuery))}
              onClick={handleLinkClick}
              aria-current={here(link.href) ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 px-4 py-3 text-sm font-medium text-ink-secondary transition-colors duration-150 hover:bg-surface-raised hover:text-ink",
                here(link.href) && "bg-accent/10 font-semibold text-ink"
              )}
            >
              <link.icon className={cn("h-4 w-4", here(link.href) && "text-accent")} strokeWidth={1.75} />
              {link.label}
            </Link>
          ))}
        </div>

        <div className="border-b border-border py-2">
          <p className="px-4 py-2 text-[11px] text-ink-tertiary">Tools</p>
          {TOOL_LINKS.map((link) => (
            <Link
              key={link.label}
              href={withFormatParam(link.href, formatQuery)} prefetch={routePrefetch(withFormatParam(link.href, formatQuery))}
              onClick={handleLinkClick}
              aria-current={here(link.href) ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 px-4 py-3 text-sm font-medium text-ink-secondary transition-colors duration-150 hover:bg-surface-raised hover:text-ink",
                here(link.href) && "bg-accent/10 font-semibold text-ink"
              )}
            >
              <link.icon className={cn("h-4 w-4", here(link.href) && "text-accent")} strokeWidth={1.75} />
              {link.label}
            </Link>
          ))}
        </div>

        <div className="border-b border-border py-2">
          <p className="px-4 py-2 text-[11px] text-ink-tertiary">Research</p>
          {MODEL_LINKS.map((link) => (
            <Link
              key={link.label}
              href={withFormatParam(link.href, formatQuery)} prefetch={routePrefetch(withFormatParam(link.href, formatQuery))}
              onClick={handleLinkClick}
              aria-current={here(link.href) ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 px-4 py-3 text-sm font-medium text-ink-secondary transition-colors duration-150 hover:bg-surface-raised hover:text-ink",
                here(link.href) && "bg-accent/10 font-semibold text-ink"
              )}
            >
              <link.icon className={cn("h-4 w-4", here(link.href) && "text-accent")} strokeWidth={1.75} />
              {link.label}
            </Link>
          ))}
        </div>

        <div className="py-2">
          {authLoading ? null : authError ? (
            <p role="alert" className="px-4 py-3 text-sm text-faller">{authError} <button onClick={() => void refresh()} className="text-accent">Retry</button></p>
          ) : user ? (
            <>
              {/* Personal destinations live in the My Stuff hub above. Keep
                  this area intentionally to account actions so the sheet
                  does not repeat links users have already seen. */}
              <button
                disabled={loggingOut}
                onClick={async () => {
                  setLoggingOut(true); setLogoutError(null);
                  try { await logout(); onClose(); }
                  catch { setLogoutError("Couldn’t log out. Please try again."); }
                  finally { setLoggingOut(false); }
                }}
                className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium text-ink-secondary transition-colors duration-150 hover:bg-surface-raised hover:text-ink"
              >
                <LogOut className="h-4 w-4" strokeWidth={1.75} />
                {loggingOut ? "Logging out…" : "Log out"}
              </button>
              {logoutError && <p role="alert" className="px-4 py-2 text-xs text-faller">{logoutError}</p>}
            </>
          ) : (
            <>
              <Link
                href="/login"
                onClick={handleLinkClick}
                className="flex items-center gap-3 px-4 py-3 text-sm font-medium text-ink-secondary transition-colors duration-150 hover:bg-surface-raised hover:text-ink"
              >
                <LogIn className="h-4 w-4" strokeWidth={1.75} />
                Log in
              </Link>
              <Link
                href="/signup"
                onClick={handleLinkClick}
                className="flex items-center gap-3 px-4 py-3 text-sm font-medium text-ink-secondary transition-colors duration-150 hover:bg-surface-raised hover:text-ink"
              >
                <UserPlus className="h-4 w-4" strokeWidth={1.75} />
                Sign up
              </Link>
            </>
          )}
        </div>
      </div>
    </DialogSurface>
  );
}
