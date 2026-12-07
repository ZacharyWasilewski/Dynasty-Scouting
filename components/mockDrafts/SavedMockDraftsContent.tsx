"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ClipboardList, LogIn, Trash2 } from "@/components/ui/SiteIcons";
import { Container } from "@/components/layout/Container";
import { SectionIntro } from "@/components/layout/SectionIntro";
import { EmptyState } from "@/components/ui/EmptyState";
import { useAuth } from "@/components/auth/AuthProvider";
import { getCommunityFormatLabel, type MockQBFormat, type MockTEFormat } from "@/lib/mockDraft";
import { gradeTextColorClass } from "@/lib/utils";
import { useConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/ToastProvider";

function gradeTone(grade: string | null) {
  return gradeTextColorClass(grade);
}

interface SavedDraftSummary {
  id: string;
  classYear: string;
  settings: { teams: number; qbFormat: MockQBFormat; teFormat: MockTEFormat; slot?: number };
  overallGrade: string | null;
  createdAt: string;
  firstPicks?: string[];
}

function draftTitle(draft: SavedDraftSummary): string {
  const slot = draft.settings.slot ? `Pick 1.${String(draft.settings.slot).padStart(2, "0")}` : `${draft.classYear} Mock Draft`;
  const picks = draft.firstPicks?.filter(Boolean) ?? [];
  return picks.length ? `${slot} · ${picks.join(", ")}` : slot;
}

export function SavedMockDraftsContent() {
  const { user, loading: authLoading } = useAuth();
  const [drafts, setDrafts] = useState<SavedDraftSummary[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirm, confirmDialog] = useConfirmDialog();
  const { showToast } = useToast();

  useEffect(() => {
    if (!user) return;
    let active = true;
    setDrafts(null);
    setLoadError(null);
    fetch("/api/mock-drafts")
      .then(async (res) => { if (!res.ok) throw new Error(); return res.json(); })
      .then((data) => {
        if (!Array.isArray(data.drafts)) throw new Error();
        if (active) setDrafts(data.drafts);
      })
      .catch(() => { if (active) setLoadError("Couldn’t load your saved drafts."); });
    return () => { active = false; };
  }, [user, attempt]);

  async function handleDelete(id: string) {
    if (deletingId) return;
    const ok = await confirm({
      title: "Delete this draft?",
      body: "It's removed from your history and its share link stops working. This can't be undone.",
      confirmLabel: "Delete draft",
      destructive: true,
    });
    if (!ok) return;
    setDeletingId(id);
    setDeleteError(null);
    try {
      const res = await fetch(`/api/mock-drafts/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      setDrafts((prev) => prev?.filter((d) => d.id !== id) ?? null);
      showToast("Draft deleted");
    } catch {
      setDeleteError("Couldn’t delete the draft. It has been kept here; please try again.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <main>
      {confirmDialog}
      <SectionIntro
        icon={ClipboardList}
        eyebrow="Your History"
        title="Mock Drafts"
        description="Every mock draft you've completed while logged in, saved automatically."
       variant="utility" />
      <section className="py-10">
        {/* Same container as the title, so the list lines up with it on wide screens. */}
        <Container>
          <div className="max-w-2xl">
          {deleteError && <p role="alert" className="mb-4 text-sm text-faller">{deleteError}</p>}
          {authLoading ? (
            <div className="h-24" />
          ) : !user ? (
            <EmptyState
              icon={LogIn}
              title="Log in to see your saved mock drafts."
              description="Every draft you complete while logged in is saved to your account automatically, so you can look back on it any time."
              preview={{ heading: "Your mock drafts" }}
              action={{ label: "Log in", href: `/login?redirect=${encodeURIComponent("/mock-drafts")}` }}
            />
          ) : loadError ? (
            <div role="alert" className="text-sm text-ink">{loadError} <button className="text-accent" onClick={() => setAttempt((n) => n + 1)}>Retry</button></div>
          ) : drafts === null ? (
            <div className="h-24" />
          ) : drafts.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="Your mock drafts will show up here."
              description="Run one against computer opponents that draft from the live board. Every completed draft saves automatically while you're logged in, so you can look back at how it played out."
              action={{ label: "Start your first mock draft", href: "/mock-draft" }}
            />
          ) : (
            <div className="border border-border bg-surface">
              {drafts.map((draft) => (
                <div
                  key={draft.id}
                  className="flex items-center gap-3 border-b border-border px-4 py-3.5 last:border-0"
                >
                  <Link href={`/mock-drafts/${draft.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                    <span className={`w-10 shrink-0 font-data text-2xl font-bold ${gradeTone(draft.overallGrade)}`}>
                      {draft.overallGrade ?? "—"}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink group-hover:text-accent">
                        {draftTitle(draft)}
                      </p>
                      {/* Wraps rather than truncates so the date is never cut off on a phone. */}
                      <p className="mt-0.5 font-mono text-[11px] text-ink-tertiary">
                        {new Date(draft.createdAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                        {" · "}{draft.classYear} · {draft.settings.teams}-team · {getCommunityFormatLabel(draft.settings.qbFormat, draft.settings.teFormat)}
                      </p>
                    </div>
                  </Link>
                  <button
                    onClick={() => handleDelete(draft.id)}
                    disabled={deletingId !== null}
                    aria-label="Delete this saved draft"
                    className="flex shrink-0 items-center justify-center p-2 -m-2 text-ink-tertiary transition-colors duration-150 hover:text-faller disabled:opacity-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
          </div>
        </Container>
      </section>
    </main>
  );
}
