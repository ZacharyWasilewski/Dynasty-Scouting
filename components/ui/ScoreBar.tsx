import { cn } from "@/lib/utils";

/**
 * Thin 0-100 track under a score so rows can be compared at a glance.
 * Purely decorative (the number next to it carries the value).
 */
export function ScoreBar({
  value,
  color,
  className,
}: {
  value: number | undefined;
  color?: string;
  className?: string;
}) {
  if (value === undefined || !Number.isFinite(value)) return null;
  const pct = Math.max(0, Math.min(100, value));
  return (
    <span
      aria-hidden="true"
      className={cn("block h-[3px] w-[88px] max-w-full overflow-hidden rounded-full bg-border", className)}
    >
      <span className="block h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: color }} />
    </span>
  );
}
