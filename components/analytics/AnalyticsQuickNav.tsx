"use client";

import { useEffect, useState } from "react";
import { InPageAnchor } from "@/components/ui/InPageAnchor";
import { cn } from "@/lib/utils";

const SECTIONS = [
  { id: "performance", label: "Performance" },
  { id: "score-quality", label: "Score Quality" },
  { id: "historical", label: "Historical" },
  { id: "schools", label: "Schools" },
] as const;

/**
 * Sticky in-page navigation for Analytics. Highlights the section currently
 * in view so it reads as tabs, not loose text.
 */
export function AnalyticsQuickNav() {
  const [active, setActive] = useState<string>(SECTIONS[0].id);

  useEffect(() => {
    const update = () => {
      const line = window.innerHeight * 0.3;
      let current: string = SECTIONS[0].id;
      for (const { id } of SECTIONS) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= line) current = id;
      }
      setActive(current);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  return (
    <nav
      aria-label="Analytics sections"
      id="analytics-quick-nav"
      className="sticky top-[var(--nav-offset)] z-40 flex gap-x-5 overflow-x-auto sm:gap-x-7 border-b border-border bg-surface/95 px-4 backdrop-blur-md transition-[top] duration-300 sm:px-6 lg:px-8"
    >
      {SECTIONS.map(({ id, label }) => (
        <InPageAnchor
          key={id}
          targetId={id}
          extraOffsetId="analytics-quick-nav"
          aria-current={active === id ? "true" : undefined}
          className={cn(
            "-mb-px shrink-0 border-b-2 py-3.5 text-sm transition-colors duration-150",
            active === id
              ? "border-accent font-semibold text-ink"
              : "border-transparent font-medium text-ink-tertiary hover:text-ink"
          )}
        >
          {label}
        </InPageAnchor>
      ))}
    </nav>
  );
}
