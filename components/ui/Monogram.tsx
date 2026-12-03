import { cn } from "@/lib/utils";

/** Initials fallback for a missing player photo. */
export function Monogram({
  name,
  color,
  className,
}: {
  name: string;
  color?: string;
  className?: string;
}) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  return (
    <div
      role="img"
      aria-label={name}
      className={cn("flex h-full w-full items-center justify-center bg-surface-raised font-headline tracking-tight", className)}
      style={{ color: color ?? "var(--color-ink-tertiary)" }}
    >
      {initials}
    </div>
  );
}
