import ladder from "@/lib/data/validationLadder.json";

type LadderRow = { key: string; label: string; kind: string; note: string; auc: number; ci: number[] };
type Delta = { a: string; b: string; delta: number; ci: number[] };

// AUC axis runs from 0.5 (a coin flip) to 1.0 (perfect ranking).
const pct = (auc: number) => `${Math.max(0, Math.min(100, ((auc - 0.5) / 0.5) * 100))}%`;

function delta(a: string, b: string): Delta | undefined {
  return (ladder.deltas as Delta[]).find((d) => d.a === a && d.b === b);
}
function signed(n: number) {
  return `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(3)}`;
}
function distinguishable(d: Delta | undefined) {
  return !!d && ((d.ci[0] ?? 0) > 0 || (d.ci[1] ?? 0) < 0);
}

function Rows({ rows }: { rows: LadderRow[] }) {
  return (
    <div className="mt-3 divide-y divide-border border-y border-border">
      {rows.map((r) => (
        <div key={r.key} className="py-3">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-sm font-medium text-ink">
              {r.label}
              {r.kind === "published" && <span className="ml-2 font-mono text-[11px] uppercase tracking-wide text-ink-tertiary">as published</span>}
            </p>
            <p className="shrink-0 font-mono text-sm tabular-nums text-ink">{r.auc.toFixed(3)}</p>
          </div>
          <div className="relative mt-2 h-2 bg-border" aria-hidden="true">
            <div className="absolute inset-y-0 left-0 bg-accent" style={{ width: pct(r.auc), opacity: r.kind === "published" ? 1 : 0.7 }} />
            <div className="absolute -inset-y-0.5 border-x border-ink-secondary" style={{ left: pct(r.ci[0] ?? 0.5), width: `calc(${pct(r.ci[1] ?? 1)} - ${pct(r.ci[0] ?? 0.5)})` }} />
          </div>
          <p className="mt-1.5 text-xs text-ink-tertiary">
            {r.note} Plausible range {(r.ci[0] ?? 0).toFixed(3)}–{(r.ci[1] ?? 0).toFixed(3)}.
          </p>
        </div>
      ))}
    </div>
  );
}

export function ValidationLadder() {
  const opp = delta("cap_opp", "capital");
  const metrics = delta("cap_metrics", "capital");
  const full = delta("pro", "capital");
  const pre = delta("pre", "mock");

  return (
    <section className="rounded-xl border border-border-strong bg-surface p-6 sm:p-8" aria-labelledby="validation-ladder-title">
      <span className="font-headline text-sm uppercase text-accent">Draft-Capital Check</span>
      <h3 id="validation-ladder-title" className="mt-2 font-display text-xl font-semibold tracking-tightest text-ink sm:text-2xl">
        Does it beat draft capital alone?
      </h3>
      {/* Lead with the answer; the method sits one tap away. Both claims
          come from this page's own panels (same-round AUC gaps in "Is it
          just draft order?", the opportunity row below). */}
      <p className="mt-3 max-w-3xl text-base font-semibold leading-relaxed text-ink">
        Among players taken in the same part of Rounds 1–3, the Prospect Score separates hits from misses better than pick order alone. Across the whole draft, draft capital carries most of the signal, and the draft-night Opportunity label adds the clearest lift on top of it.
      </p>
      <details className="mt-2">
        <summary className="cursor-pointer text-sm font-medium text-accent">How this was measured</summary>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-secondary">
        Every other chart on this page is retrospective: the weights and tier lines were set looking at the same history they are graded on. This panel is stricter for the rows marked as refit. Each of those classes from {ladder.testYears[0]} to {ladder.testYears[1]} ({ladder.n} resolved prospects) is scored by a simple model that only saw earlier classes, so those rows are held out. Rows marked “as published” are not: their weights were chosen with the full history in view. The number shown is AUC: the chance that a randomly chosen hit is ranked above a randomly chosen miss. 0.500 is a coin flip and 1.000 is perfect.
      </p>
      </details>

      <h4 className="mt-6 font-headline text-sm uppercase text-ink-tertiary">After the draft</h4>
      <Rows rows={ladder.postDraft as LadderRow[]} />

      <h4 className="mt-6 font-headline text-sm uppercase text-ink-tertiary">Before the draft</h4>
      <Rows rows={ladder.preDraft as LadderRow[]} />

      <div className="mt-6 border border-border bg-void/40 p-4">
        <p className="font-headline text-sm uppercase text-ink">What this shows</p>
        <ul className="mt-2 space-y-2 text-sm leading-relaxed text-ink-secondary">
          <li>
            Draft pick alone already ranks hits well ({(ladder.postDraft[0]?.auc ?? 0).toFixed(3)}). That is the bar to beat.
          </li>
          <li>
            Adding the draft-night Opportunity label is what moves the needle ({opp ? signed(opp.delta) : "n/a"} AUC{distinguishable(opp) ? ", larger than chance" : ", within chance"}). Measured on top of the NFL pick, the college-metrics row adds {metrics ? signed(metrics.delta) : "n/a"} AUC in this test{distinguishable(metrics) ? "" : " (within chance)"}.
          </li>
          <li>
            The published Prospect Score sits {full ? signed(full.delta) : "n/a"} above draft pick alone{distinguishable(full) ? "" : ", a gap too small to separate from chance with this many prospects"}.
          </li>
          <li>
            Before the draft, the published Pre-Draft Score is {pre ? signed(pre.delta) : "n/a"} versus the mock-draft slot alone. It is built to be used when mock consensus is thin or missing (most devy prospects), where no such baseline exists, so this compares it on the one set of players where both are available. On that set it does not outpredict the mock slot alone; its value is the context (opportunity, metrics) around a pick.
          </li>
        </ul>
      </div>

      <p className="mt-4 max-w-3xl text-xs leading-relaxed text-ink-tertiary">
        Method: {ladder.method} Plausible ranges are 95% bootstrap intervals; ranges that overlap mean the difference may be noise. Base hit rate in this window is {Math.round(ladder.baseRate * 100)}% ({ladder.hits} of {ladder.n}). Classes after {ladder.testYears[1]} are excluded because their outcome windows are still open. This panel is computed offline from the historical sheet and does not change with the league-format selector. Opportunity labels are set from the draft-night roster and contract situation, never from later results.
      </p>
    </section>
  );
}
