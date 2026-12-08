"use client";

import { useEffect, useState } from "react";
import { Loader2, Search, ArrowLeft, AlertTriangle, LogIn, Trash2, ChevronRight } from "@/components/ui/SiteIcons";
import { cn } from "@/lib/utils";
import { track } from "@/lib/track";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToast } from "@/components/ui/ToastProvider";
import { useAuth } from "@/components/auth/AuthProvider";
import { TeamSyncResults, type NeedsResult } from "@/components/teamSync/TeamSyncResults";

interface LeagueSummary {
  leagueId: string;
  name: string;
  season: string;
}

interface TeamSummary {
  rosterId: number;
  teamName: string;
}

interface SavedTeam {
  id: string;
  leagueId: string;
  rosterId: number;
  leagueName: string;
  teamName: string;
  updatedAt?: string;
}

const EYEBROW = "mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-tertiary";

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
}

function syncedLabel(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `Synced ${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
}

type Step =
  | { kind: "start" }
  | { kind: "userLeagues"; leagues: LeagueSummary[] }
  | { kind: "teams"; leagueId: string; leagueName: string; teams: TeamSummary[] }
  | { kind: "results"; result: NeedsResult };

export function TeamSyncContent() {
  const { user, loading: authLoading } = useAuth();
  const { showToast } = useToast();
  const [step, setStep] = useState<Step>({ kind: "start" });
  const [mode, setMode] = useState<"leagueId" | "username">("leagueId");
  const [leagueIdInput, setLeagueIdInput] = useState("");
  const [username, setUsername] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedTeams, setSavedTeams] = useState<SavedTeam[] | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    fetch("/api/sleeper?action=saved")
      .then((res) => res.json())
      .then((data) => setSavedTeams(data.teams ?? []))
      .catch(() => setSavedTeams([]));
  }, [user]);

  if (authLoading) {
    return <div className="h-24" />;
  }

  if (!user) {
    return (
      <EmptyState
        icon={LogIn}
        title="Log in to sync your Sleeper league."
        description="Connect your Sleeper league so your roster and draft picks carry into the mock draft. Accounts are free."
        preview={{ heading: "Your league" }}
        action={{ label: "Log in", href: `/login?redirect=${encodeURIComponent("/team-sync")}` }}
      />
    );
  }

  async function loadTeams(leagueId: string) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/sleeper?action=teams&leagueId=${encodeURIComponent(leagueId)}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Something went wrong.");
        return;
      }
      setStep({ kind: "teams", leagueId: data.leagueId, leagueName: data.leagueName, teams: data.teams });
    } catch {
      setError("Couldn't reach Sleeper. Try again in a moment.");
    } finally {
      setLoading(false);
    }
  }

  async function submitLeagueId(e: React.FormEvent) {
    e.preventDefault();
    if (!leagueIdInput.trim()) return;
    await loadTeams(leagueIdInput.trim());
  }

  async function submitUsername(e: React.FormEvent) {
    e.preventDefault();
    if (!username.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/sleeper?action=leagues&username=${encodeURIComponent(username.trim())}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Something went wrong.");
        return;
      }
      if (!data.leagues.length) {
        setError(`No leagues found for "${username}" this season.`);
        return;
      }
      setStep({ kind: "userLeagues", leagues: data.leagues });
    } catch {
      setError("Couldn't reach Sleeper. Try again in a moment.");
    } finally {
      setLoading(false);
    }
  }

  async function loadNeeds(leagueId: string, rosterId: number) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/sleeper?action=needs&leagueId=${leagueId}&rosterId=${rosterId}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Something went wrong.");
        return;
      }
      setStep({ kind: "results", result: data });
      track("team_synced", "/team-sync");
      showToast("Team synced");
      // Persisted to the account, not the browser — this is what
      // makes the sync survive a page reload/new device, and is also
      // what Mock Draft reads to know which team to suggest against.
      fetch("/api/sleeper", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leagueId, rosterId, leagueName: data.leagueName, teamName: data.teamName }),
      })
        .then((r) => r.json())
        .then(() => fetch("/api/sleeper?action=saved").then((r) => r.json()).then((d) => setSavedTeams(d.teams ?? [])))
        .catch(() => {});
    } catch {
      setError("Couldn't reach Sleeper. Try again in a moment.");
    } finally {
      setLoading(false);
    }
  }

  async function removeSavedTeam(id: string) {
    setRemovingId(id);
    try {
      await fetch(`/api/sleeper?id=${id}`, { method: "DELETE" });
      setSavedTeams((prev) => prev?.filter((t) => t.id !== id) ?? null);
    } finally {
      setRemovingId(null);
    }
  }

  function reset() {
    setStep({ kind: "start" });
    setError(null);
  }

  if (step.kind === "start") {
    return (
      <div className="max-w-2xl">
        <div className="mb-6 rounded-2xl border border-border bg-surface p-5 shadow-[0_16px_50px_rgba(15,23,42,0.06)] sm:p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">Connect Your League</p>
          <h2 className="mt-2 font-display text-xl font-semibold text-ink">Turn your roster into draft context.</h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-ink-secondary">Sync a Sleeper league to see positional strengths and weaknesses, draft-pick capital, and prospect targets built from Dynasty Database&apos;s existing grades. The goal is prospect intelligence for your roster, not a generic league manager.</p>
        </div>
      <div className="max-w-md">
        {savedTeams && savedTeams.length > 0 && (
          <div className="mb-6">
            <p className={EYEBROW}>Your synced teams</p>
            <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_16px_50px_rgba(15,23,42,0.06)]">
              {savedTeams.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center gap-1 border-b border-border last:border-0"
                >
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => loadNeeds(t.leagueId, t.rosterId)}
                    className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 text-left transition-colors duration-150 hover:bg-surface-raised/60 disabled:opacity-50"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent/10 font-headline text-[15px] text-accent">
                      {initials(t.teamName)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold text-ink">{t.teamName}</span>
                      <span className="mt-0.5 block truncate text-xs text-ink-tertiary">
                        {t.leagueName}
                        {syncedLabel(t.updatedAt) && ` · ${syncedLabel(t.updatedAt)}`}
                      </span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-ink-tertiary" />
                  </button>
                  <button
                    type="button"
                    disabled={removingId === t.id}
                    onClick={() => removeSavedTeam(t.id)}
                    aria-label={`Remove ${t.teamName}`}
                    className="mr-2 shrink-0 rounded-lg p-2.5 text-ink-tertiary transition-colors duration-150 hover:bg-faller/10 hover:text-faller disabled:opacity-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
            <p className={cn(EYEBROW, "mb-0 mt-7")}>Sync another league</p>
          </div>
        )}

        <div className="mb-4 inline-flex h-10 rounded-full border border-border-strong bg-surface p-[3px]">
          {(["leagueId", "username"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setMode(m);
                setError(null);
              }}
              className={cn(
                "h-full rounded-full px-3.5 text-[13px] font-semibold transition-colors duration-150",
                mode === m ? "bg-accent text-white" : "text-ink-secondary hover:text-ink"
              )}
            >
              {m === "leagueId" ? "League ID" : "Username"}
            </button>
          ))}
        </div>

        {mode === "leagueId" ? (
          <>
            <form onSubmit={submitLeagueId} className="flex gap-2">
              <input
                value={leagueIdInput}
                onChange={(e) => setLeagueIdInput(e.target.value)}
                placeholder="Sleeper league ID"
                className="min-w-0 flex-1 rounded-xl border border-border-strong bg-surface px-3 py-2.5 text-base text-ink placeholder:text-ink-tertiary focus:border-accent focus:outline-none"
              />
              <button
                type="submit"
                disabled={loading}
                className="flex shrink-0 items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-accent-dim disabled:opacity-50"
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                Go
              </button>
            </form>
            {loading && (
              <div className="mt-3 flex items-center gap-2 text-xs text-ink-secondary">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading your league…
              </div>
            )}
            <p className="mt-3 text-xs text-ink-tertiary">
              Find this in the Sleeper app under your league&apos;s settings, or in the URL when you&apos;re viewing
              your league on sleeper.com, it&apos;s the long number after{" "}
              <span className="text-ink-secondary">/leagues/</span>. This is more reliable than a username, since it
              points straight at the league instead of requiring your exact login username.
            </p>
          </>
        ) : (
          <>
            <form onSubmit={submitUsername} className="flex gap-2">
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Your Sleeper username"
                className="min-w-0 flex-1 rounded-xl border border-border-strong bg-surface px-3 py-2.5 text-base text-ink placeholder:text-ink-tertiary focus:border-accent focus:outline-none"
              />
              <button
                type="submit"
                disabled={loading}
                className="flex shrink-0 items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-accent-dim disabled:opacity-50"
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                Find leagues
              </button>
            </form>
            {loading && (
              <div className="mt-3 flex items-center gap-2 text-xs text-ink-secondary">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Finding your Sleeper leagues…
              </div>
            )}
            <p className="mt-3 text-xs text-ink-tertiary">
              This is your Sleeper login username, not a display/team name, if you&apos;re not sure, use your League
              ID instead. Nothing gets written back to Sleeper; this only reads public league info.
            </p>
          </>
        )}

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-faller/30 bg-faller/10 px-3 py-2.5 text-xs text-faller">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {error}
          </div>
        )}
      </div>
      </div>
    );
  }

  if (step.kind === "userLeagues") {
    return (
      <div className="max-w-md">
        <button type="button" onClick={reset} className="mb-4 flex items-center gap-1.5 text-xs text-ink-tertiary hover:text-ink">
          <ArrowLeft className="h-3.5 w-3.5" /> Back
        </button>
        <p className={EYEBROW}>Pick a league</p>
        <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_16px_50px_rgba(15,23,42,0.06)]">
          {step.leagues.map((l) => (
            <button
              key={l.leagueId}
              type="button"
              disabled={loading}
              onClick={() => loadTeams(l.leagueId)}
              className="flex w-full items-center gap-3 border-b border-border px-4 py-3.5 text-left last:border-0 transition-colors duration-150 hover:bg-surface-raised/70 active:bg-surface-raised/70 disabled:opacity-50 disabled:active:bg-transparent"
            >
              <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink">{l.name}</span>
              <span className="shrink-0 rounded-full border border-border-strong px-2 py-0.5 text-[11px] font-semibold text-ink-secondary">{l.season}</span>
              <ChevronRight className="h-4 w-4 shrink-0 text-ink-tertiary" />
            </button>
          ))}
        </div>
        {loading && (
          <div className="mt-4 flex items-center gap-2 text-xs text-ink-secondary">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading teams…
          </div>
        )}
        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-faller/30 bg-faller/10 px-3 py-2.5 text-xs text-faller">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {error}
          </div>
        )}
      </div>
    );
  }

  if (step.kind === "teams") {
    return (
      <div className="max-w-md">
        <button type="button" onClick={reset} className="mb-4 flex items-center gap-1.5 text-xs text-ink-tertiary hover:text-ink">
          <ArrowLeft className="h-3.5 w-3.5" /> Back
        </button>
        <p className={EYEBROW}>Which team is yours in {step.leagueName}?</p>
        <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_16px_50px_rgba(15,23,42,0.06)]">
          {step.teams.map((t) => (
            <button
              key={t.rosterId}
              type="button"
              disabled={loading}
              onClick={() => loadNeeds(step.leagueId, t.rosterId)}
              className="flex w-full items-center gap-3 border-b border-border px-4 py-3 text-left last:border-0 transition-colors duration-150 hover:bg-surface-raised/70 active:bg-surface-raised/70 disabled:opacity-50 disabled:active:bg-transparent"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-raised font-headline text-sm text-ink-secondary">{initials(t.teamName)}</span>
              <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink">{t.teamName}</span>
              <ChevronRight className="h-4 w-4 shrink-0 text-ink-tertiary" />
            </button>
          ))}
        </div>
        {loading && (
          <div className="mt-4 flex items-center gap-2 text-xs text-ink-secondary">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Pulling your roster…
          </div>
        )}
        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-faller/30 bg-faller/10 px-3 py-2.5 text-xs text-faller">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {error}
          </div>
        )}
      </div>
    );
  }

  return <TeamSyncResults result={step.result} onReset={reset} />;
}
