import { STATS_COLUMNS, careerTotals, type CollegeSeasonRow, type StatsPosition } from "@/lib/collegeStatsModel";
import { cn } from "@/lib/utils";

function prettyTeam(slug: string | undefined): string {
  if (!slug) return "";
  return slug.split("-").map((w) => (w.length <= 3 ? w.toUpperCase() : w[0]!.toUpperCase() + w.slice(1))).join(" ");
}

/**
 * One table for a player's whole college career: a row per season, then a
 * career row. Columns depend on the position (see STATS_COLUMNS). On phones the
 * Year and School columns stay put while the stat columns scroll sideways.
 */
export function CollegeStatsTable({ rows, position, school }: { rows: CollegeSeasonRow[]; position: StatsPosition; school?: string }) {
  const columns = STATS_COLUMNS[position];
  const career = careerTotals(rows);
  const teams = new Set(rows.map((r) => r.teamId ?? r.team ?? ""));
  const multiTeam = teams.size > 1;
  const showCareer = rows.length > 1;

  const head = "whitespace-nowrap px-2.5 py-2 text-right font-mono text-xs font-medium uppercase tracking-wide text-ink-tertiary sm:text-[11px]";
  const cell = "px-2.5 py-2.5 text-right tabular-nums";

  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-surface">
      <table className="w-full min-w-[520px] border-collapse text-sm">
        <thead>
          <tr className="bg-void/60">
            <th scope="col" className={cn(head, "sticky left-0 z-10 bg-surface text-left")}>Year</th>
            <th scope="col" className={cn(head, "text-left")}>School</th>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={cn(head, c.groupStart && "border-l border-border")}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={`${r.season}-${r.teamId ?? r.team ?? ""}`} className="border-t border-border">
              <td className="sticky left-0 z-10 bg-surface px-2.5 py-2.5 text-left font-medium text-ink">{r.season}</td>
              <td className="px-2.5 py-2.5 text-left text-ink-secondary">{multiTeam ? prettyTeam(r.team) || school : school || prettyTeam(r.team)}</td>
              {columns.map((c) => {
                const v = c.value(r);
                return <td key={c.key} className={cn(cell, "text-ink", c.groupStart && "border-l border-border")}>{v === undefined ? "—" : c.format(v)}</td>;
              })}
            </tr>
          ))}
          {showCareer && (
            <tr className="border-t border-border-strong bg-void/60 font-semibold">
              <td className="sticky left-0 z-10 bg-surface-raised px-2.5 py-2.5 text-left text-ink">Career</td>
              <td className="px-2.5 py-2.5" />
              {columns.map((c) => {
                const v = c.value(career);
                return <td key={c.key} className={cn(cell, "text-ink", c.groupStart && "border-l border-border")}>{v === undefined ? "—" : c.format(v)}</td>;
              })}
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
