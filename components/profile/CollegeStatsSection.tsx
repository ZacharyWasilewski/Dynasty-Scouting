import { SectionHeading } from "@/components/layout/SectionHeading";
import { CollegeStatsTable } from "@/components/profile/CollegeStatsTable";
import { statsPositionFor, type CollegeSeasonRow } from "@/lib/collegeStatsModel";
import type { Prospect } from "@/types/prospect";

/**
 * College production for the profile's Stats tab. Rows come from our own database
 * (filled by the admin sweep); the page only renders this when rows exist.
 */
export function CollegeStatsSection({ prospect, rows }: { prospect: Prospect; rows: CollegeSeasonRow[] }) {
  const position = statsPositionFor(prospect.position);
  if (!position || rows.length === 0) return null;
  return (
    <section id="college-stats" className="scroll-mt-[calc(var(--nav-offset)+56px)] border-border bg-surface py-7 sm:border-t sm:py-8">
      <div className="p-4 sm:p-5 lg:p-7 xl:p-8">
        <SectionHeading eyebrow="College stats" title="Production by season" />
        <div className="mt-5">
          <CollegeStatsTable rows={rows} position={position} school={prospect.school} />
        </div>
        <p className="mt-3 text-xs text-ink-tertiary">Source: ESPN. Totals include every college season on record; a dash means no value was recorded.</p>
      </div>
    </section>
  );
}
