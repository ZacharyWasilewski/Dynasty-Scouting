import { cn } from "@/lib/utils";
import { formatDataUpdated } from "@/lib/formatDataUpdated";

/**
 * Small, unobtrusive "Updated <date, time>" stamp, in the same format as
 * the footer's "Data updated" line (see lib/formatDataUpdated.ts).
 */
export function DataFreshness({ lastUpdated, className }: { lastUpdated: Date | null; className?: string }) {
  if (!lastUpdated) return null;
  const formatted = formatDataUpdated(lastUpdated);

  return (
    <span className={cn("font-headline text-sm uppercase text-ink-tertiary", className)}>
      Updated {formatted}
    </span>
  );
}
