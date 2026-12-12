"use client";

import { useId, useMemo, useRef, useState } from "react";
import { X, Search, Users } from "@/components/ui/SiteIcons";
import type { Prospect } from "@/types/prospect";
import { SchoolLogo } from "@/components/ui/SchoolLogo";
import { playerMatchScore } from "@/lib/search";

function rankResults(query: string, prospects: Prospect[], position?: string): Prospect[] {
  if (!query.trim()) return [];
  return prospects
    .filter((p) => !position || p.position === position)
    .map((p) => ({ p, score: playerMatchScore(p, query, []) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || (a.p.ddRankSuperflex ?? 9999) - (b.p.ddRankSuperflex ?? 9999) || a.p.name.localeCompare(b.p.name))
    .slice(0, 8)
    .map((r) => r.p);
}

export function PlayerPicker({
  label,
  prospects,
  positionFilter,
  selected,
  onSelect,
  disabled,
  disabledHint,
}: {
  label: string;
  prospects: Prospect[];
  positionFilter?: string;
  selected: Prospect | null;
  onSelect: (p: Prospect | null) => void;
  disabled?: boolean;
  disabledHint?: string;
}) {
  const resultsId = useId();
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const results = useMemo(() => rankResults(query, prospects, positionFilter), [query, prospects, positionFilter]);
  const showDropdown = focused && query.trim().length > 0;

  return (
    <div className="relative">
      <span className="font-headline text-sm uppercase text-ink-tertiary">{label}</span>

      {selected ? (
        <div className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-border-strong bg-surface p-4">
          <div className="min-w-0">
            <p className="truncate font-headline text-lg uppercase leading-tight text-ink">{selected.name}</p>
            <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-ink-tertiary">
              {selected.position} · <SchoolLogo url={selected.schoolLogoUrl} size={12} /> {selected.school ?? "—"} · {selected.draftClass ?? "—"}
            </p>
          </div>
          <button
            onClick={() => {
              onSelect(null);
              setQuery("");
            }}
            className="relative shrink-0 text-ink-tertiary transition-colors duration-150 after:absolute after:-inset-3.5 after:content-[''] hover:text-ink"
            aria-label={`Clear ${label}`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <div className="relative mt-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-tertiary" />
          <input
            ref={inputRef}
            aria-label={label}
            value={query}
            disabled={disabled}
            onChange={(e) => setQuery(e.target.value)}
            role="combobox"
            aria-autocomplete="list"
            aria-controls={resultsId}
            aria-expanded={showDropdown}
            onKeyDown={e => { if (e.key === "Escape") { setFocused(false); return; } if (e.key === "ArrowDown") { e.preventDefault(); inputRef.current?.parentElement?.querySelector<HTMLButtonElement>("button")?.focus(); } }}
            onFocus={() => setFocused(true)}
            onBlur={(e) => { if (!e.currentTarget.parentElement?.contains(e.relatedTarget)) setFocused(false); }}
            placeholder={disabled ? disabledHint ?? "Select the other player first" : positionFilter ? `Search ${positionFilter}s` : "Search prospects"}
            className="w-full rounded-xl border border-border-strong bg-surface py-3 pl-10 pr-4 text-base text-ink placeholder:text-ink-tertiary focus:border-accent/50 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
          />

          {showDropdown && (
            <div id={resultsId} role="listbox" aria-label={`${label} results`} className="absolute left-0 right-0 top-full z-50 mt-1 max-h-72 overflow-y-auto rounded-xl border border-border-strong bg-surface shadow-xl">
              {results.length === 0 ? (
                <p className="p-4 text-xs text-ink-tertiary">No matches.</p>
              ) : (
                results.map((p) => (
                  <button
                    key={p.id}
                    role="option"
                    aria-selected={false}
                    onMouseDown={(e) => e.preventDefault()}
                    onKeyDown={e => { if (e.key === "Escape") { inputRef.current?.focus(); setFocused(false); } if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); const buttons = Array.from(e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>("button") ?? []); const index = buttons.indexOf(e.currentTarget); buttons[(index + (e.key === "ArrowDown" ? 1 : buttons.length - 1)) % buttons.length]?.focus(); } }}
                    onClick={() => {
                      onSelect(p);
                      setQuery("");
                    }}
                    className="flex w-full items-center justify-between gap-3 border-b border-border p-3 text-left transition-colors duration-100 last:border-b-0 hover:bg-surface-raised"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">{p.name}</p>
                      <p className="flex items-center gap-1 truncate text-xs text-ink-tertiary">
                        {p.position} · <SchoolLogo url={p.schoolLogoUrl} size={12} /> {p.school ?? "—"} · {p.draftClass ?? "—"}
                      </p>
                    </div>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
