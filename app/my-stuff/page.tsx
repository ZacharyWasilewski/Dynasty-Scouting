"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bookmark, ListOrdered, ClipboardList, Link2, LogIn, ArrowRight, ShieldCheck } from "@/components/ui/SiteIcons";
import { Container } from "@/components/layout/Container";
import { SectionIntro } from "@/components/layout/SectionIntro";
import { EmptyState } from "@/components/ui/EmptyState";
import { useAuth } from "@/components/auth/AuthProvider";
import { AccountDeletion } from "@/components/account/AccountDeletion";
import { NotificationPreferences } from "@/components/account/NotificationPreferences";
import { useWatchlist } from "@/components/watchlist/WatchlistProvider";
import { relativeTimeAgo, gradeTextColorClass, cn } from "@/lib/utils";

interface CardStatus {
  loading: boolean;
  error?: boolean;
  detail: string;
}

export default function MyStuffPage() {
  const { user, loading: authLoading } = useAuth();
  const { ids: watchlistIds, count: watchlistCount, loadError: watchlistError, hydrated: watchlistHydrated } = useWatchlist();

  const [boards, setBoards] = useState<CardStatus & { count: number; list: { classYear: string; updatedAt: string; editable: boolean }[] }>({ loading: true, detail: "", count: 0, list: [] });
  const [drafts, setDrafts] = useState<CardStatus & { count: number; latest: { grade: string | null; title: string; createdAt: string } | null }>({ loading: true, detail: "", count: 0, latest: null });
  const [teams, setTeams] = useState<CardStatus & { count: number; grade: string | null; moversCount: number }>({
    loading: true,
    detail: "",
    count: 0,
    grade: null,
    moversCount: 0,
  });
  // How many of the player's own watchlisted prospects have a
  // tracked Pre-Draft Score change — see /api/trending. Only devy
  // prospects ever have a delta (drafted players' DD Score is
  // settled), so this is naturally 0 for anyone whose watchlist is
  // all veterans, not a sign anything's broken.
  const [watchlistMoversCount, setWatchlistMoversCount] = useState<number | null>(null);
  // "Since you were last here" — see lib/usageTracking.ts for why
  // this has to read the OLD value before recording the new visit.
  // null means either not logged in yet, still loading, or this is
  // genuinely the user's first-ever visit — all three cases just
  // skip the callout rather than showing something misleading.
  const [previousVisit, setPreviousVisit] = useState<Date | null>(null);

  useEffect(() => {
    if (!user) return;
    fetch("/api/last-seen", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ page: "my-stuff" }),
    })
      .then((r) => { if (!r.ok) throw new Error("Could not load"); return r.json(); })
      .then((d: { previousVisit: string | null }) => {
        if (d.previousVisit) setPreviousVisit(new Date(d.previousVisit));
      })
      .catch(() => {});
  }, [user]);

  useEffect(() => {
    if (!user) return;
    fetch("/api/board")
      .then((r) => { if (!r.ok) throw new Error("Could not load"); return r.json(); })
      .then((d: { classYears: string[]; boards?: { classYear: string; updatedAt: string }[] }) => {
        const list = (d.boards ?? []).map((b) => ({ ...b, editable: (d.classYears ?? []).includes(b.classYear) }));
        setBoards({ loading: false, count: list.length, detail: list.map((b) => b.classYear).join(", "), list });
      })
      .catch(() => setBoards({ loading: false, error: true, count: 0, detail: "", list: [] }));

    fetch("/api/mock-drafts")
      .then((r) => { if (!r.ok) throw new Error("Could not load"); return r.json(); })
      .then((d: { drafts: { overallGrade: string | null; createdAt: string; classYear: string; settings?: { slot?: number }; firstPicks?: string[] }[] }) => {
        const n = d.drafts?.length ?? 0;
        const first = d.drafts?.[0];
        const latest = first
          ? {
              grade: first.overallGrade,
              title: [first.settings?.slot ? `Pick 1.${String(first.settings.slot).padStart(2, "0")}` : `${first.classYear} mock`, (first.firstPicks ?? []).filter(Boolean).join(", ")].filter(Boolean).join(" · "),
              createdAt: first.createdAt,
            }
          : null;
        setDrafts({ loading: false, count: n, detail: "", latest });
      })
      .catch(() => setDrafts({ loading: false, error: true, count: 0, detail: "", latest: null }));

    fetch("/api/sleeper?action=saved")
      .then((r) => { if (!r.ok) throw new Error("Could not load"); return r.json(); })
      .then((d: { teams: { leagueId: string; rosterId: number; teamName: string }[] }) => {
        const n = d.teams?.length ?? 0;
        const detail = n > 0 ? d.teams.map((t) => t.teamName).join(", ") : "";
        const mostRecent = d.teams?.[0];
        if (!mostRecent) {
          setTeams({ loading: false, count: n, detail, grade: null, moversCount: 0 });
          return;
        }
        // Full needs computation (grade + movers) for whichever team
        // was synced most recently — same "most recent wins" rule
        // Mock Draft's own synced-needs lookup already uses.
        fetch(`/api/sleeper?action=needs&leagueId=${mostRecent.leagueId}&rosterId=${mostRecent.rosterId}`)
          .then((r) => { if (!r.ok) throw new Error("Could not load"); return r.json(); })
          .then((needsData: { overallGrade?: { grade: string }; moversAtNeeds?: unknown[] }) => {
            setTeams({
              loading: false,
              count: n,
              detail,
              grade: needsData.overallGrade?.grade ?? null,
              moversCount: needsData.moversAtNeeds?.length ?? 0,
            });
          })
          .catch(() => setTeams({ loading: false, count: n, detail, grade: null, moversCount: 0 }));
      })
      .catch(() => setTeams({ loading: false, error: true, count: 0, detail: "", grade: null, moversCount: 0 }));
  }, [user]);

  useEffect(() => {
    if (!user || !watchlistHydrated || watchlistIds.size === 0) {
      setWatchlistMoversCount(watchlistHydrated ? 0 : null);
      return;
    }
    fetch("/api/trending")
      .then((r) => { if (!r.ok) throw new Error("Could not load"); return r.json(); })
      .then((d: { deltas: Record<string, number> }) => {
        const moved = Object.keys(d.deltas ?? {}).filter((id) => watchlistIds.has(id)).length;
        setWatchlistMoversCount(moved);
      })
      .catch(() => setWatchlistMoversCount(0));
  }, [user, watchlistHydrated, watchlistIds]);

  const loadErr = "Couldn’t load. Refresh to try again.";

  function shortDate(iso: string): string {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }
  function editedLabel(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86_400_000);
    if (days <= 0) return "edited today";
    if (days === 1) return "edited yesterday";
    return `edited ${shortDate(iso)}`;
  }

  const cards: { icon: typeof Bookmark; title: string; href: string; loading: boolean; body: React.ReactNode }[] = [
    {
      icon: Bookmark,
      title: "Watchlist",
      href: "/watchlist",
      loading: !watchlistHydrated || watchlistMoversCount === null,
      body: watchlistError ? (
        <p className="text-[13px] text-ink-secondary">{loadErr}</p>
      ) : watchlistCount === 0 ? (
        <p className="text-[13px] text-ink-secondary">Save players with the bookmark icon to keep an eye on them.</p>
      ) : (
        <p className="flex items-baseline gap-2 text-[13px] text-ink-secondary">
          <span className="font-headline text-[28px] leading-none text-ink">{watchlistCount}</span>
          <span>
            player{watchlistCount === 1 ? "" : "s"} saved
            {watchlistMoversCount ? <span className="text-accent"> · {watchlistMoversCount} moved recently</span> : null}
          </span>
        </p>
      ),
    },
    {
      icon: ListOrdered,
      title: "My Big Board",
      href: "/board",
      loading: boards.loading,
      body: boards.error ? (
        <p className="text-[13px] text-ink-secondary">{loadErr}</p>
      ) : boards.list.length === 0 ? (
        <p className="text-[13px] text-ink-secondary">Rank a draft class your own way, starting from DD Score order.</p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {boards.list.map((b) => (
            <span
              key={b.classYear}
              className={cn(
                "rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                b.editable ? "border-accent text-accent" : "border-border-strong text-ink-secondary"
              )}
            >
              {b.classYear} · {b.editable ? editedLabel(b.updatedAt) : "read-only"}
            </span>
          ))}
        </div>
      ),
    },
    {
      icon: ClipboardList,
      title: "Mock Drafts",
      href: "/mock-drafts",
      loading: drafts.loading,
      body: drafts.error ? (
        <p className="text-[13px] text-ink-secondary">{loadErr}</p>
      ) : !drafts.latest ? (
        <p className="text-[13px] text-ink-secondary">Finished mock drafts save here automatically.</p>
      ) : (
        <div className="flex items-center gap-3">
          <span className={cn("w-8 shrink-0 font-headline text-[30px] leading-none", gradeTextColorClass(drafts.latest.grade))}>{drafts.latest.grade ?? "—"}</span>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold text-ink">{drafts.latest.title}</p>
            <p className="mt-0.5 text-[11px] text-ink-tertiary">
              Latest of {drafts.count} draft{drafts.count === 1 ? "" : "s"} · {shortDate(drafts.latest.createdAt)}
            </p>
          </div>
        </div>
      ),
    },
    {
      icon: Link2,
      title: "Team Sync",
      href: "/team-sync",
      loading: teams.loading,
      body: teams.error ? (
        <p className="text-[13px] text-ink-secondary">{loadErr}</p>
      ) : teams.count === 0 ? (
        <div className="flex items-center justify-between gap-3">
          <span className="text-[13px] text-ink-secondary">No league synced yet</span>
          <span className="shrink-0 rounded-[10px] bg-accent px-3 py-1.5 text-[13px] font-semibold text-white">Sync a league</span>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          {teams.grade && <span className="w-9 shrink-0 font-headline text-[30px] leading-none text-ink">{teams.grade}</span>}
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold text-ink">{teams.detail}</p>
            {teams.moversCount > 0 && (
              <p className="mt-0.5 text-[11px] text-ink-tertiary">
                {teams.moversCount} mover{teams.moversCount === 1 ? "" : "s"} at your needs
              </p>
            )}
          </div>
        </div>
      ),
    },
    ...(user?.isAdmin
      ? [{
          icon: ShieldCheck,
          title: "Admin Status",
          href: "/admin/status",
          loading: false,
          body: <p className="text-[13px] text-ink-secondary">Data health and refresh controls</p>,
        }]
      : []),
  ];

  return (
    <main>
      <SectionIntro
        icon={Bookmark}
        eyebrow="Your Account"
        title="My Stuff"
        description="Everything tied to your account, in one place. See what each tool is for and what has changed since you last checked."
       variant="utility" />

      <section className="py-10">
        {/* Same container as the page title, so the content lines up with it on wide screens. */}
        <Container>
          <div className="max-w-[1100px]">
          {previousVisit && (
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-tertiary">
              Since your last visit · {relativeTimeAgo(previousVisit)}
            </p>
          )}
          {authLoading ? (
            <div className="h-24" />
          ) : !user ? (
            <EmptyState
              icon={LogIn}
              title="Log in to see your saved stuff."
              description="Your watchlist, Big Boards and finished mock drafts in one place. Accounts are free."
              preview={{ heading: "Your saved stuff" }}
              action={{ label: "Log in", href: `/login?redirect=${encodeURIComponent("/my-stuff")}` }}
            />
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {cards.map((card) => (
                <Link
                  key={card.title}
                  href={card.href}
                  className="group flex min-w-0 flex-col gap-4 rounded-2xl border border-border bg-surface p-5 shadow-[0_16px_50px_rgba(15,23,42,0.06)] transition-all duration-150 hover:border-accent/40 active:scale-[0.98]"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-accent/10 text-accent">
                      <card.icon className="h-4 w-4" strokeWidth={1.75} />
                    </span>
                    <span className="font-display text-base font-semibold text-ink">{card.title}</span>
                    <ArrowRight className="ml-auto h-4 w-4 shrink-0 text-ink-tertiary transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-accent" />
                  </div>
                  <div className="min-w-0">
                    {card.loading ? <div className="h-7 w-32 animate-pulse rounded-md bg-surface-raised" /> : card.body}
                  </div>
                </Link>
              ))}
            </div>
          )}
          {user && <NotificationPreferences />}
          {user && <AccountDeletion />}
          </div>
        </Container>
      </section>
    </main>
  );
}
