"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Horizontal scroller that shows a fade on the right edge while more content
 * is hidden, so a clipped chart does not look like the data simply ends.
 */
export function ScrollFade({ children, label = "Scrollable chart" }: { children: ReactNode; label?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setMore(el.scrollWidth - el.clientWidth - el.scrollLeft > 4);
  }, []);

  useEffect(() => {
    measure();
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, [measure]);

  return (
    <div className="relative">
      {/* Focusable so keyboard users can scroll it with the arrow keys. */}
      <div ref={ref} onScroll={measure} tabIndex={0} role="region" aria-label={label} className="overflow-x-auto pb-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
        {children}
      </div>
      {more && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-1 right-0 top-0 w-12 bg-gradient-to-l from-surface to-transparent"
        />
      )}
    </div>
  );
}
