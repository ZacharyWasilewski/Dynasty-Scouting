"use client";

import { useEffect } from "react";
import { markPopState } from "@/lib/formatPersistence";

const SCROLL_KEY_PREFIX = "dd-scroll:";
const RESTORE_WINDOW_MS = 2500;

function currentKey(): string {
  return SCROLL_KEY_PREFIX + window.location.pathname + window.location.search;
}

// Mounted once in the root layout, which never unmounts across
// client-side route changes — so this listener is never subject to a
// race against any individual page's own mount/unmount order. It
// timestamps every real Back/Forward so listing pages can tell "I'm
// mounting because of an actual Back button" apart from a fresh visit,
// a reload, or a normal link click.
//
// It also remembers the scroll position of each URL and puts it back on
// Back/Forward. The browser's own restoration runs before long lists
// (rankings, class boards) have finished rendering, so the page is still
// too short and the position lands well above where you left. Here the
// restore waits, for up to 2.5s, until the page is tall enough, and stops
// the moment you scroll or touch the page yourself.
export function BackNavTracker() {
  useEffect(() => {
    let ignoreUntil = 0;
    let frame = 0;

    function record() {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        if (Date.now() < ignoreUntil) return;
        try {
          sessionStorage.setItem(currentKey(), String(Math.round(window.scrollY)));
        } catch {
          // sessionStorage unavailable (private mode, etc.)
        }
      });
    }

    // A link click saves the position first, then ignores the scroll-to-top
    // that the next page's navigation causes so it can't overwrite it.
    function onClick(event: MouseEvent) {
      const link = (event.target as Element | null)?.closest?.("a[href]");
      if (!link) return;
      try {
        sessionStorage.setItem(currentKey(), String(Math.round(window.scrollY)));
      } catch {
        // ignore
      }
      ignoreUntil = Date.now() + 600;
    }

    function onPopState() {
      markPopState();
      ignoreUntil = Date.now() + RESTORE_WINDOW_MS;
      let target: number | null = null;
      try {
        const raw = sessionStorage.getItem(currentKey());
        target = raw === null ? null : Number(raw);
      } catch {
        target = null;
      }
      if (target === null || !Number.isFinite(target) || target <= 0) {
        ignoreUntil = 0;
        return;
      }
      const goal = target;
      const started = Date.now();
      let cancelled = false;
      const cancel = () => {
        cancelled = true;
        ignoreUntil = 0;
      };
      window.addEventListener("wheel", cancel, { once: true, passive: true });
      window.addEventListener("touchstart", cancel, { once: true, passive: true });
      window.addEventListener("keydown", cancel, { once: true });
      const tick = () => {
        if (cancelled) return;
        const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
        if (maxScroll >= goal - 2) {
          window.scrollTo(0, goal);
          if (Math.abs(window.scrollY - goal) <= 2) {
            ignoreUntil = 0;
            return;
          }
        }
        if (Date.now() - started > RESTORE_WINDOW_MS) {
          ignoreUntil = 0;
          return;
        }
        window.requestAnimationFrame(tick);
      };
      window.requestAnimationFrame(tick);
    }

    window.addEventListener("popstate", onPopState);
    window.addEventListener("scroll", record, { passive: true });
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("scroll", record);
      document.removeEventListener("click", onClick, true);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return null;
}
