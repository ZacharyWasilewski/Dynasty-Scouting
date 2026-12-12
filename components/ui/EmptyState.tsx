import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import type { ComponentType } from "react";

interface EmptyStateProps {
  icon: ComponentType<{ className?: string; strokeWidth?: number }>;
  /** Optional so a genuinely conditional case (e.g. two entirely
   *  different messages depending on whether a filter is active) can
   *  skip this and supply its own text via children instead, rather
   *  than being forced through one fixed title. */
  title?: string;
  description?: string;
  /** Rendered as a real Button — for a login prompt or similar primary
   *  action. Using an actual button rather than a text link matters
   *  here specifically: this same "Log in to continue" action used to
   *  be styled two different ways across sibling pages (a prominent
   *  Button on some, a subdued text link on others) for the identical
   *  purpose, which is exactly the kind of inconsistency a shared
   *  component is meant to prevent. */
  action?: { label: string; href: string };
  /** Escape hatch for a genuinely different situation — e.g.
   *  PositionExplorer's "no results" state, where the action is
   *  "clear filters" (not navigation) and needs the current position's
   *  own theme color rather than the site accent. */
  children?: React.ReactNode;
  /** Logged-out gates only: a faded skeleton of what the page looks like once
   *  signed in (placeholder bars, no real data) so the page is not just one small card. */
  preview?: { heading: string; rows?: number };
  className?: string;
}

export function EmptyState({ icon: Icon, title, description, action, children, className, preview }: EmptyStateProps) {
  const card = (
    <div
      className={cn(
        "flex flex-col items-center gap-3 rounded-lg border border-border bg-surface px-6 py-16 text-center",
        // Logged-out "Log in to…" gates share one compact, centred
        // card on every page instead of stretching to the page width.
        action?.href.startsWith("/login") &&
          "mx-auto w-full max-w-md rounded-xl py-12 shadow-[0_8px_30px_-12px_rgba(20,22,27,0.18)]",
        className
      )}
    >
      <Icon className="h-6 w-6 text-ink-tertiary" strokeWidth={1.5} />
      {title && <p className="text-sm font-medium text-ink-secondary">{title}</p>}
      {description && <p className="max-w-xs text-xs leading-relaxed text-ink-tertiary">{description}</p>}
      {action && (action.href.startsWith("/login") ? (
        // Logged-out gates: accounts are free, so the primary action is
        // creating one; logging in stays right beside it. The signup page
        // already honours the same ?redirect= the login link carries.
        <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
          <Button href={action.href.replace(/^\/login/, "/signup")}>Create a free account</Button>
          <Button href={action.href} variant="secondary">
            {action.label}
          </Button>
        </div>
      ) : (
        <Button href={action.href} className="mt-2">
          {action.label}
        </Button>
      ))}
      {children}
    </div>
  );
  if (!preview) return card;
  const rows = preview.rows ?? 5;
  return (
    <div className="relative mx-auto w-full max-w-3xl">
      {/* The example fades out (border included) so its outline doesn't
          poke out around the card that sits on top of it. */}
      <div
        aria-hidden="true"
        className="overflow-hidden rounded-xl border border-border bg-surface [mask-image:linear-gradient(to_bottom,#000_35%,transparent_92%)]"
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3 font-mono text-[11px] font-semibold uppercase tracking-widest2 text-ink-tertiary">
          <span>{preview.heading}</span>
          <span>Example</span>
        </div>
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-4 border-b border-border px-4 py-3 last:border-b-0">
            <span className="w-5 font-mono text-xs text-ink-tertiary">{i + 1}</span>
            <span className="h-3 rounded bg-border" style={{ width: `${46 - i * 4}%` }} />
            <span className="ml-auto h-3 w-10 rounded bg-accent/25" />
          </div>
        ))}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 top-11 bg-gradient-to-b from-void/30 to-void" />
      </div>
      <div className="-mt-24 relative z-10 px-4">{card}</div>
    </div>
  );
}
