"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import { DialogSurface } from "@/components/ui/DialogSurface";

export interface ConfirmOptions {
  title: string;
  body?: string;
  confirmLabel: string;
  /** Red confirm button for destructive actions. */
  destructive?: boolean;
}

/**
 * The site's own confirmation dialog, in place of window.confirm (which
 * can't be styled and looks different in every browser).
 *
 *   const [confirm, confirmDialog] = useConfirmDialog();
 *   if (!(await confirm({ title: "Delete this draft?", confirmLabel: "Delete", destructive: true }))) return;
 *   ...
 *   return <>{confirmDialog}...</>;
 */
export function useConfirmDialog(): [(options: ConfirmOptions) => Promise<boolean>, ReactNode] {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((value: boolean) => void) | null>(null);

  const confirm = useCallback((next: ConfirmOptions) => {
    resolver.current?.(false);
    setOptions(next);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const close = (value: boolean) => {
    resolver.current?.(value);
    resolver.current = null;
    setOptions(null);
  };

  const dialog = options ? (
    <DialogSurface onClose={() => close(false)} aria-label={options.title} className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-void/80 backdrop-blur-sm" onClick={() => close(false)} />
      <div className="relative z-10 w-full max-w-sm border border-border-strong bg-surface p-5 shadow-xl">
        <h2 className="text-base font-semibold text-ink">{options.title}</h2>
        {options.body && <p className="mt-2 text-sm leading-relaxed text-ink-secondary">{options.body}</p>}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={() => close(false)}
            className="min-h-11 border border-border-strong bg-surface px-4 text-sm font-semibold text-ink-secondary transition-colors hover:text-ink"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => close(true)}
            className={`min-h-11 px-4 text-sm font-semibold text-white transition-colors ${options.destructive ? "bg-faller hover:bg-faller/90" : "bg-accent hover:bg-accent/90"}`}
          >
            {options.confirmLabel}
          </button>
        </div>
      </div>
    </DialogSurface>
  ) : null;

  return [confirm, dialog];
}
