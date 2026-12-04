"use client";

import { useState } from "react";
import { Share2 } from "@/components/ui/SiteIcons";

/** Shares the current page with the device share sheet, or copies the link. */
export function ShareLinkButton({ className, label = "Share" }: { className?: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  async function share() {
    const url = window.location.href;
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ title: document.title, url });
        return;
      }
    } catch {
      return; // dismissed the share sheet
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked: nothing else to do */
    }
  }
  return (
    <button type="button" onClick={share} className={className ?? "inline-flex items-center gap-1.5 border border-border-strong px-2.5 py-1.5 text-xs text-ink-secondary hover:text-ink"}>
      <Share2 className="h-3.5 w-3.5" /> {copied ? "Link copied" : label}
    </button>
  );
}
