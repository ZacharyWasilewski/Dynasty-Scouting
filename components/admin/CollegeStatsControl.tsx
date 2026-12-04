"use client";

import { useCallback, useEffect, useState } from "react";

interface Progress { running: boolean; total: number; done: number; found: number; skipped: number; failed: number; current: string | null }
interface Sample { player_id: string; outcome: string; detail: string | null; espn_id: string | null }
interface Status { progress: Progress; summary: { outcome: string; count: number }[]; samples?: Sample[] }

/** Admin-only controls for the one-time college stats sweep (see lib/collegeStats.ts). */
export function CollegeStatsControl() {
  const [status, setStatus] = useState<Status | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [probeId, setProbeId] = useState("");
  const [draftClass, setDraftClass] = useState("");
  const [probeOut, setProbeOut] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showMisses, setShowMisses] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/college-stats");
      if (res.ok) setStatus(await res.json());
    } catch { /* keep the last status */ }
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 4000);
    return () => clearInterval(t);
  }, [load]);

  async function post(body: Record<string, unknown>) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/college-stats", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) { setMessage(data.error ?? "Request failed."); return null; }
      return data;
    } catch {
      setMessage("Couldn't reach the server.");
      return null;
    } finally {
      setBusy(false);
      void load();
    }
  }

  async function start(force: boolean) {
    const data = await post({ action: "start", force, draftClass: draftClass.trim() || undefined });
    if (data) setMessage(data.started ? `Sweep started: ${data.queued} players queued (${data.eligible} eligible).` : data.reason ?? "Not started.");
  }

  async function probe() {
    setProbeOut(null);
    const data = await post({ action: "probe", id: probeId.trim() });
    if (data) setProbeOut(JSON.stringify(data, null, 2));
  }

  const p = status?.progress;
  const btn = "min-h-10 rounded-lg border border-border-strong bg-surface px-3 text-sm font-medium text-ink hover:border-accent/50 disabled:opacity-50";

  return (
    <div className="mt-8 rounded-xl border border-border bg-surface p-4">
      <p className="font-headline text-sm uppercase text-ink-tertiary">College stats sweep</p>
      <p className="mt-2 text-sm text-ink-secondary">
        Pulls every college season from ESPN once and stores it in the database. Players already swept are skipped unless you force a re-sweep.
      </p>

      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className="text-xs text-ink-tertiary">
          Test one player (id)
          <input value={probeId} onChange={(e) => setProbeId(e.target.value)} placeholder="carnell-tate-2026" className="mt-1 block h-10 w-60 rounded-lg border border-border-strong bg-surface px-3 text-sm text-ink" />
        </label>
        <button className={btn} disabled={busy || !probeId.trim()} onClick={() => void probe()}>Test</button>
      </div>
      {probeOut && <pre className="mt-3 max-h-80 overflow-auto rounded-lg bg-void p-3 text-[11px] leading-snug text-ink-secondary">{probeOut}</pre>}

      <div className="mt-5 flex flex-wrap items-end gap-3">
        <label className="text-xs text-ink-tertiary">
          Class (optional)
          <input value={draftClass} onChange={(e) => setDraftClass(e.target.value)} placeholder="all classes" className="mt-1 block h-10 w-32 rounded-lg border border-border-strong bg-surface px-3 text-sm text-ink" />
        </label>
        <button className={btn} disabled={busy || p?.running} onClick={() => void start(false)}>Start sweep</button>
        <button className={btn} disabled={busy || p?.running} onClick={() => void start(true)}>Force re-sweep</button>
        <button className={btn} disabled={busy || !p?.running} onClick={() => void post({ action: "cancel" })}>Stop</button>
      </div>
      {message && <p className="mt-3 text-sm text-ink-secondary">{message}</p>}

      {p && (p.running || p.total > 0) && (
        <p className="mt-3 text-sm text-ink-secondary">
          {p.running ? "Running" : "Last run"}: {p.done} of {p.total} done · {p.found} with stats · {p.failed} errors · {p.skipped} skipped{p.current ? ` · now: ${p.current}` : ""}
        </p>
      )}
      {status?.samples && status.samples.length > 0 && (
        <div className="mt-3">
          <button className="text-sm font-medium text-accent hover:underline" onClick={() => setShowMisses((v) => !v)}>{showMisses ? "Hide" : "Show"} examples of players without stats</button>
          {showMisses && (
            <ul className="mt-2 max-h-96 space-y-2 overflow-auto text-[11px] leading-snug text-ink-secondary">
              {status.samples.map((m) => (
                <li key={m.player_id} className="rounded-lg bg-void p-2">
                  <span className="font-semibold text-ink">{m.player_id}</span> · {m.outcome}{m.espn_id ? ` · espn ${m.espn_id}` : ""}
                  <br />{(m.detail ?? "").slice(0, 400)}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {status && status.summary.length > 0 && (
        <p className="mt-2 text-xs text-ink-tertiary">Stored results: {status.summary.map((s) => `${s.outcome} ${s.count}`).join(" · ")}</p>
      )}
    </div>
  );
}
