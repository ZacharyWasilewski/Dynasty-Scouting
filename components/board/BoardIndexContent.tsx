"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ListOrdered, LogIn } from "@/components/ui/SiteIcons";
import { Container } from "@/components/layout/Container";
import { SectionIntro } from "@/components/layout/SectionIntro";
import { EmptyState } from "@/components/ui/EmptyState";
import { useAuth } from "@/components/auth/AuthProvider";

type SavedBoard = { classYear: string; updatedAt: string };

function editedLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86_400_000);
  if (days <= 0) return "Edited today";
  if (days === 1) return "Edited yesterday";
  return `Edited ${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
}

export function BoardIndexContent({ classYears }: { classYears: string[] }) {
  const { user, loading: authLoading } = useAuth();
  // The user's saved boards, so a tile can say "Continue" and a board for a
  // class that's no longer offered still has a way in (opened read-only).
  const [saved, setSaved] = useState<SavedBoard[]>([]);
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    fetch("/api/board")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { boards?: SavedBoard[] } | null) => {
        if (!cancelled && Array.isArray(data?.boards)) setSaved(data.boards);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user]);
  const savedByYear = new Map(saved.map((b) => [b.classYear, b]));
  const years = [...new Set([...classYears, ...saved.map((b) => b.classYear)])].sort();

  return (
    <main>
      <SectionIntro
        icon={ListOrdered}
        eyebrow="Your Rankings"
        title="My Big Board"
        description="Build your own personal ranking for any active draft class, starting from DD Score order. Only you see it."
        variant="utility"
      >
        <p className="text-sm text-ink-tertiary">
          Just want to bookmark a few players without ranking them?{" "}
          <Link href="/watchlist" className="text-accent underline decoration-1 underline-offset-[3px]">
            Try your Watchlist
          </Link>
          .
        </p>
      </SectionIntro>
      <section className="py-10">
        <Container className="max-w-2xl">
          {authLoading ? (
            <div className="h-24" />
          ) : !user ? (
            <EmptyState
              icon={LogIn}
              title="Log in to build your own board."
              description="Reorder any class into your own personal ranking. It is saved to your account and visible only to you."
              preview={{ heading: "Your board" }}
              action={{ label: "Log in", href: `/login?redirect=${encodeURIComponent("/board")}` }}
            />
          ) : (
            <>
              <div className="mb-5 rounded-2xl border border-border bg-surface p-5 shadow-[0_16px_50px_rgba(15,23,42,0.06)]">
                <p className="font-headline text-sm uppercase text-accent">Build Your Big Board</p>
                <p className="mt-2 text-sm leading-relaxed text-ink-secondary">Start with Dynasty Database&apos;s rankings, then reorder a class into your own rookie board. Your changes are saved to your account and stay separate from the public DD rankings.</p>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {years.map((year) => {
                const board = savedByYear.get(year);
                const open = classYears.includes(year);
                return (
                  <Link
                    key={year}
                    href={`/board/${year}`}
                    prefetch={false}
                    className={`rounded-2xl border bg-surface px-4 py-5 text-center shadow-[0_16px_50px_rgba(15,23,42,0.06)] transition-colors duration-150 hover:border-accent/50 ${board && open ? "border-accent/40" : "border-border"}`}
                  >
                    <span className="font-headline text-3xl leading-none text-ink">{year}</span>
                    <p className={`mt-1 font-headline text-sm uppercase ${board && open ? "text-accent" : "text-ink-tertiary"}`}>
                      {!board ? "Build board" : open ? "Continue board" : "View saved board"}
                    </p>
                    {board && (
                      <p className="mt-1 text-[11px] text-ink-tertiary">
                        {open ? editedLabel(board.updatedAt) : "Read-only, class closed"}
                      </p>
                    )}
                  </Link>
                );
              })}
              </div>
            </>
          )}
        </Container>
      </section>
    </main>
  );
}
