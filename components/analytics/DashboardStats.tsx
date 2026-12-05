import type { Prospect } from "@/types/prospect";
import { overallStats } from "@/lib/analytics";
import { DataFreshness } from "@/components/ui/DataFreshness";

// Each QB is graded on 7 data points; RB/WR/TE are graded on 8.
const DATA_POINTS_PER_POSITION: Record<string, number> = {
  QB: 7,
  RB: 8,
  WR: 8,
  TE: 8,
};

export function DashboardStats({ prospects, lastUpdated }: { prospects: Prospect[]; lastUpdated?: Date | null }) {
  const stats = overallStats(prospects);

  const totalDataPoints = prospects.reduce(
    (sum, p) => sum + (DATA_POINTS_PER_POSITION[p.position] ?? 0),
    0
  );

  const items = [
    { label: "Prospects Tracked", value: stats.total.toLocaleString("en-US") },
    { label: "Prospects Scored", value: stats.scored.toLocaleString("en-US") },
    { label: "Total Data Points", value: totalDataPoints.toLocaleString("en-US") },
    { label: "Draft Classes Graded", value: String(stats.classesTracked) },
  ];

  return (
    <div>
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border lg:grid-cols-4">
      {items.map((item) => (
        <div key={item.label} className="flex min-h-[142px] flex-col items-center justify-center bg-surface p-4 text-center sm:min-h-[164px] sm:p-6">
          <span className="max-w-full font-headline text-sm uppercase leading-relaxed text-ink-tertiary">
            {item.label}
          </span>
          <p className="mt-2 font-headline text-4xl leading-none text-ink sm:text-5xl">
            {item.value}
          </p>
        </div>
      ))}
      </div>
      <p className="mt-3 text-[11px] leading-relaxed text-ink-tertiary">Tracked = unique prospects in the canonical database. Scored = prospects with a computed overall model score. The two populations are intentionally different.</p>
      {lastUpdated && <DataFreshness lastUpdated={lastUpdated} className="mt-2 block" />}
    </div>
  );
}
