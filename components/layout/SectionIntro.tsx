import type { LucideIcon } from "@/components/ui/SiteIcons";
import type { ReactNode } from "react";
import { Container } from "@/components/layout/Container";

export function SectionIntro({
  icon: _icon,
  eyebrow,
  title,
  description,
  children,
  variant = "editorial",
}: {
  icon: LucideIcon;
  eyebrow: string;
  title: string;
  description: string;
  /** Optional extra content rendered right after the description,
   *  inside the same padded intro block (e.g. a cross-link to a
   *  related feature) — avoids callers having to fight this
   *  section's own top/bottom padding with margin hacks. */
  children?: ReactNode;
  /** Utility intros are intentionally more compact than editorial pages so
   * personal tools don't all inherit the same oversized landing-page header. */
  variant?: "editorial" | "utility";
}) {
  const utility = variant === "utility";
  return (
    <section className={utility ? "border-b border-border bg-void" : "border-b border-border bg-grid-columns"}>
      <Container className={utility ? "py-9 sm:py-11" : "flex flex-col items-start py-20 lg:py-24"}>
        {utility ? (
          // Utility intros drop the icon tile: the nav already says where
          // you are, and the tile was a different size/colour per page.
          <div>
            <span className="font-headline text-sm uppercase text-accent">{eyebrow}</span>
            <h1 className="mt-2 font-headline text-4xl uppercase leading-[0.95] tracking-tight text-ink sm:text-6xl">{title}</h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-secondary">{description}</p>
            {children && <div className="mt-4">{children}</div>}
          </div>
        ) : (
          <>
            <span className="font-headline text-sm uppercase text-accent">{eyebrow}</span>
            <h1 className="mt-3 font-headline text-4xl uppercase leading-[0.95] tracking-tight text-ink sm:text-6xl">{title}</h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-ink-secondary">{description}</p>
            {children && <div className="mt-4">{children}</div>}
          </>
        )}
      </Container>
    </section>
  );
}
