import { formatSigned } from "@/lib/formatNumber";
import data from "@/lib/data/withinRange.json";

type Row = { label: string; n: number; hits: number; score: number; pick: number; delta: number; ci: number[] };

const signed = (n: number) => formatSigned(n);
const separable = (r: Row) => (r.ci[0] ?? 0) > 0 || (r.ci[1] ?? 0) < 0;

export function WithinRangeCheck() {
  const rows = data.rows as Row[];
  return (
    <section className="rounded-xl border border-border-strong bg-surface p-6 sm:p-8" aria-labelledby="within-range-title">
      <span className="font-headline text-sm uppercase text-accent">Same Draft Range</span>
      <h3 id="within-range-title" className="mt-2 font-display text-xl font-semibold tracking-tightest text-ink sm:text-2xl">
        Is it just draft order?
      </h3>
      <p className="mt-3 max-w-3xl text-sm leading-relaxed text-ink-secondary">
        The panel above splits each pick band into higher and lower scores. This one asks the stricter follow-up: among players taken in the same part of the draft, does the score still rank hits above misses better than pick order alone? Each row compares the published Prospect Score with draft pick alone, using AUC (0.500 is a coin flip). This is retrospective: published weights, all {data.n.toLocaleString()} drafted prospects with a resolved outcome, {data.years[0]}–{data.years[1]} classes.
      </p>
      <div className="mt-4 divide-y divide-border border-y border-border">
        {rows.map((r) => (
          <div key={r.label} className="py-3">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-sm font-medium text-ink">{r.label}</p>
              <p className="shrink-0 font-mono text-sm tabular-nums text-ink">{signed(r.delta)}</p>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-ink-tertiary">
              {r.n} players, {r.hits} hits ({Math.round((r.hits / r.n) * 100)}%). Score AUC {r.score.toFixed(3)} vs pick {r.pick.toFixed(3)}. Plausible range for the difference {signed(r.ci[0] ?? 0)} to {signed(r.ci[1] ?? 0)}
              {separable(r) ? ", larger than chance." : ", within chance."}
            </p>
          </div>
        ))}
      </div>
      <p className="mt-4 max-w-3xl text-xs leading-relaxed text-ink-tertiary">
        Ranges are 95% bootstrap intervals. Because the published weights were chosen with this history in view, these gaps are likely somewhat optimistic; the held-out rows above are the stricter test. Within the later rounds the sample of hits is small, so that range is wide.
      </p>
    </section>
  );
}
