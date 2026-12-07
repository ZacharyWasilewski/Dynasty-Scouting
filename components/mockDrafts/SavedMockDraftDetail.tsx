"use client";

import { SavedDraftBoard, type SavedBoardPick } from "@/components/mockDrafts/SavedDraftBoard";
import { playerHref } from "@/lib/playerLinks";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, LogIn, RotateCcw, Share2, Trash2 } from "@/components/ui/SiteIcons";
import { useRouter } from "next/navigation";
import { useConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/ToastProvider";
import { Container } from "@/components/layout/Container";
import { EmptyState } from "@/components/ui/EmptyState";
import { useAuth } from "@/components/auth/AuthProvider";
import { getCommunityFormatLabel, formatPick, type MockQBFormat, type MockTEFormat } from "@/lib/mockDraft";
import { gradeTextColorClass } from "@/lib/utils";

function gradeTone(grade: string) {
  return gradeTextColorClass(grade);
}

interface SavedPick {
  overall: number;
  playerId: string;
  playerName: string;
  position: string;
  tier: string | null;
  ddScore: number | null;
  grade: string;
  valueGain: number;
  scoreGap: number;
}

interface SavedDraft {
  id: string;
  classYear: string;
  settings: { fullBoard?: SavedBoardPick[]; teams: number; slot?: number; qbFormat: MockQBFormat; teFormat: MockTEFormat };
  picks: SavedPick[];
  overallGrade: string | null;
  createdAt: string;
}

/** This saved draft's own format, converted to what player links need —
 *  a Superflex TEP mock draft's picks should open to their Superflex
 *  TEP score, not silently default to plain Superflex. */
function toLeagueFormat(qb: "1QB" | "SUPERFLEX", te: "STANDARD" | "TEP"): "1QB" | "1QB_TEP" | "SUPERFLEX" | "SUPERFLEX_TEP" {
  if (qb === "SUPERFLEX") return te === "TEP" ? "SUPERFLEX_TEP" : "SUPERFLEX";
  return te === "TEP" ? "1QB_TEP" : "1QB";
}

function draftEngine(draft: { settings: Record<string, unknown> }): string | undefined {
  const e = draft.settings.engine;
  return e === "DD" || e === "COMMUNITY" || e === "BLEND" ? e : undefined;
}

export function SavedMockDraftDetail({ id }: { id: string }) {
  const { user, loading: authLoading } = useAuth();
  const [draft, setDraft] = useState<SavedDraft | null | "not-found" | "error">(null);
  const router = useRouter();
  const [confirm, confirmDialog] = useConfirmDialog();
  const { showToast } = useToast();
  const [copied, setCopied] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function share() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/shared/mock-draft/${id}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast("Couldn’t copy the link. Try again.");
    }
  }

  async function remove() {
    if (deleting) return;
    const ok = await confirm({
      title: "Delete this draft?",
      body: "It's removed from your history and its share link stops working. This can't be undone.",
      confirmLabel: "Delete draft",
      destructive: true,
    });
    if (!ok) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/mock-drafts/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      showToast("Draft deleted");
      router.push("/mock-drafts");
    } catch {
      showToast("Couldn’t delete the draft. Please try again.");
      setDeleting(false);
    }
  }

  useEffect(() => {
    if (!user) return;
    fetch(`/api/mock-drafts/${id}`)
      .then((res) => (res.status === 404 ? { draft: "not-found" } : res.ok ? res.json() : Promise.reject()))
      .then((data) => setDraft(data.draft))
      .catch(() => setDraft("error"));
  }, [user, id]);

  return (
    <main className="py-10">
      {confirmDialog}
      <Container className="max-w-2xl">
        <Link
          href="/mock-drafts"
          className="relative inline-flex items-center gap-1.5 font-mono text-xs after:absolute after:-inset-x-2 after:-inset-y-3.5 after:content-[''] text-ink-tertiary transition-colors duration-150 hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          All mock drafts
        </Link>

        {authLoading ? (
          <div className="mt-8 h-24" />
        ) : !user ? (
          <EmptyState
            icon={LogIn}
            title="Log in to view this draft."
            action={{ label: "Log in", href: `/login?redirect=${encodeURIComponent(`/mock-drafts/${id}`)}` }}
            className="mt-8"
          />
        ) : draft === null ? (
          <div className="mt-8 h-24" />
        ) : draft === "error" ? (<p role="alert" className="mt-8 text-sm">Could not load this draft. <button className="underline" onClick={() => window.location.reload()}>Try again</button></p>) : draft === "not-found" ? (
          <p className="mt-8 text-sm text-ink-tertiary">
            That draft doesn&apos;t exist, or isn&apos;t yours.
          </p>
        ) : (
          <>
            <div className="mt-5 flex items-center justify-between gap-4">
              <div>
                <p className="font-headline text-sm uppercase text-accent">
                  {new Date(draft.createdAt).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })}
                </p>
                <h1 className="mt-1 text-2xl font-semibold text-ink">{draft.classYear} Mock Draft</h1>
                <p className="mt-1 font-mono text-[11px] text-ink-tertiary">
                  {draft.settings.teams}-team · {getCommunityFormatLabel(draft.settings.qbFormat, draft.settings.teFormat)}
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="button" onClick={share} className="flex min-h-9 items-center gap-1.5 border border-border-strong bg-surface px-3 text-xs text-ink-secondary transition-colors hover:text-ink">
                    {copied ? <Check className="h-3.5 w-3.5 text-riser" /> : <Share2 className="h-3.5 w-3.5" />}
                    {copied ? "Link copied" : "Share"}
                  </button>
                  <Link
                    href={`/mock-draft?${new URLSearchParams({ class: draft.classYear, teams: String(draft.settings.teams), qb: draft.settings.qbFormat, te: draft.settings.teFormat, slot: String(draft.settings.slot ?? 1), ...(draftEngine(draft) ? { engine: draftEngine(draft) as string } : {}) })}`}
                    className="flex min-h-9 items-center gap-1.5 border border-border-strong bg-surface px-3 text-xs text-ink-secondary transition-colors hover:text-ink"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Draft again
                  </Link>
                  <button type="button" onClick={remove} disabled={deleting} className="flex min-h-9 items-center gap-1.5 border border-faller/40 bg-surface px-3 text-xs text-faller transition-colors hover:bg-faller/5 disabled:opacity-50">
                    <Trash2 className="h-3.5 w-3.5" /> {deleting ? "Deleting…" : "Delete"}
                  </button>
                </div>
              </div>
              {draft.overallGrade && (
                <div className={`text-6xl font-bold tracking-tight ${gradeTone(draft.overallGrade)}`}>
                  {draft.overallGrade}
                </div>
              )}
            </div>

            <SavedDraftBoard picks={draft.settings.fullBoard} slot={draft.settings.slot} teams={draft.settings.teams} format={toLeagueFormat(draft.settings.qbFormat, draft.settings.teFormat)} />
            <div className="mt-6 border border-border bg-surface">
              <div className="border-b border-border px-4 py-3">
                <p className="text-[11px] text-ink-tertiary">Your picks</p>
              </div>
              {draft.picks.map((pick) => (
                <div key={pick.overall} className="flex items-center gap-3 border-b border-border px-4 py-3 last:border-0">
                  <div className="w-12 shrink-0 font-mono text-[11px] text-ink-tertiary">
                    {formatPick(pick.overall, draft.settings.teams)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <Link href={playerHref(pick.playerId, toLeagueFormat(draft.settings.qbFormat, draft.settings.teFormat))} className="truncate text-sm font-semibold text-ink hover:text-accent hover:underline">
                      {pick.playerName}
                    </Link>
                    <p className="mt-0.5 text-[11px] text-ink-tertiary">
                      {pick.position} · {pick.tier ?? "TBD"} · {draft.settings.fullBoard?.find((b) => b.playerId === pick.playerId)?.scoreLabel ?? "Score"} {pick.ddScore?.toFixed(1) ?? "TBD"}
                    </p>
                  </div>
                  <div className={`font-data text-lg font-bold ${gradeTone(pick.grade)}`}>{pick.grade}</div>
                </div>
              ))}
            </div>
          </>
        )}
      </Container>
    </main>
  );
}
