"use client";

import { useEffect, useMemo, useState } from "react";
import type { Prospect } from "@/types/prospect";
import {
  getRankForFormat,
  formatPick,
  getTierForFormat,
  simulateAvailability,
  type AvailabilityOutlook as Outlook,
  type CommunityPlayer,
  type MockSettings,
} from "@/lib/mockDraft";

/**
 * "Who could still be there at my next pick?" Runs a few hundred quick
 * simulations of the other teams' picks with the same weights the live draft
 * uses, then shows how often each player lasts. Computed only on request.
 */
export function AvailabilityOutlook({
  available,
  settings,
  community,
  ddRankMap,
  currentOverall,
  userPickNumbers,
  isUserTurn,
  maxOverall,
}: {
  available: Prospect[];
  settings: MockSettings;
  community?: Map<string, CommunityPlayer>;
  ddRankMap?: Map<string, number>;
  currentOverall: number;
  userPickNumbers: Set<number> | null;
  isUserTurn: boolean;
  maxOverall: number;
}) {
  const [outlook, setOutlook] = useState<Outlook | null>(null);
  const [none, setNone] = useState(false);

  // Any change to the board makes the last estimate stale.
  useEffect(() => { setOutlook(null); setNone(false); }, [currentOverall, settings.engine, settings.qbFormat, settings.teFormat]);

  const picks = useMemo(() => {
    if (userPickNumbers) return userPickNumbers;
    const set = new Set<number>();
    for (let o = 1; o <= maxOverall; o++) if (((o - 1) % settings.teams) + 1 === settings.slot) set.add(o);
    return set;
  }, [userPickNumbers, maxOverall, settings.teams, settings.slot]);

  const rankOf = (p: Prospect) => ddRankMap?.get(p.id) ?? getRankForFormat(p, settings.qbFormat, settings.teFormat) ?? 999999;

  function run() {
    const result = simulateAvailability({ available, settings, community, ddRankMap, currentOverall, userPickNumbers: picks, isUserTurn, maxOverall });
    setNone(!result);
    setOutlook(result);
  }

  const byId = new Map(available.map((p) => [p.id, p]));
  // Best-ranked players with a real chance (5%+) of lasting. Players who
  // are gone in practically every simulation aren't listed one by one;
  // they're summed up in a single line instead.
  const ranked = outlook
    ? [...outlook.estimates].filter((e) => byId.has(e.playerId)).sort((a, b) => rankOf(byId.get(a.playerId) as Prospect) - rankOf(byId.get(b.playerId) as Prospect))
    : [];
  const rows = ranked.filter((e) => e.probability >= 0.05).slice(0, 8);
  const firstShown = rows[0];
  const goneAhead = firstShown ? ranked.indexOf(firstShown) : ranked.length;

  let hint: string | null = null;
  if (outlook && outlook.picksBetween >= 3) {
    const pool = outlook.estimates.map((e) => ({ p: byId.get(e.playerId), prob: e.probability })).filter((x): x is { p: Prospect; prob: number } => !!x.p);
    const top = [...pool].sort((a, b) => rankOf(a.p) - rankOf(b.p))[0];
    const tier = top ? getTierForFormat(top.p, settings.qbFormat, settings.teFormat) : undefined;
    if (top && tier) {
      const sameTier = pool.filter((x) => getTierForFormat(x.p, settings.qbFormat, settings.teFormat) === tier);
      const expected = sameTier.reduce((sum, x) => sum + x.prob, 0);
      const target = formatPick(outlook.targetOverall, settings.teams);
      if (sameTier.length >= 3 && expected >= 2) {
        hint = `${sameTier.length} ${tier}-tier players are on the board and about ${expected.toFixed(1)} are expected to last to ${target}. There is no need to reach for one now, and trading down could still land a ${tier}-tier player.`;
      } else if (expected < 1) {
        hint = `The ${tier} tier is unlikely to last to ${target} (about ${expected.toFixed(1)} expected). If you want one, this is the time to take it.`;
      }
    }
  }

  return (
    <div className="border-t border-border bg-surface px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-ink-secondary">Who could last to my next pick?</p>
        <div className="flex items-center gap-2">
          {(outlook || none) && (
            <button type="button" onClick={() => { setOutlook(null); setNone(false); }} className="rounded-[10px] px-3 py-1.5 text-xs font-semibold text-ink-tertiary transition-colors duration-150 hover:text-ink">
              Hide
            </button>
          )}
          <button type="button" onClick={run} className="rounded-[10px] border border-border-strong px-3 py-1.5 text-xs font-semibold text-ink-secondary transition-colors duration-150 hover:border-accent/50 hover:text-accent">
            {outlook ? "Re-run" : "Estimate"}
          </button>
        </div>
      </div>
      {none && <p className="mt-2 text-xs text-ink-tertiary">You have no later pick in this draft to estimate.</p>}
      {outlook && (
        // Capped on phones so the player list below always stays reachable.
        <div className="mt-3 max-h-[34vh] overflow-y-auto overscroll-contain lg:max-h-none lg:overflow-visible">
          <p className="text-[11px] text-ink-tertiary">
            Chance each player is still on the board at {formatPick(outlook.targetOverall, settings.teams)}, after {outlook.picksBetween} computer pick{outlook.picksBetween === 1 ? "" : "s"} ({outlook.runs} simulations).
            {outlook.assumedUserPickId && byId.get(outlook.assumedUserPickId) ? ` Assumes you take ${byId.get(outlook.assumedUserPickId)?.name} now.` : ""}
          </p>
          {goneAhead > 0 && (
            <p className="mt-2 text-xs text-ink-secondary">
              The top {goneAhead} remaining player{goneAhead === 1 ? " is" : "s are"} gone by then in nearly every simulation.
            </p>
          )}
          {rows.length > 0 ? (
            <ul className="mt-2 space-y-1.5">
              {rows.map((e) => {
                const p = byId.get(e.playerId) as Prospect;
                const pct = Math.round(e.probability * 100);
                return (
                  <li key={e.playerId} className="flex items-center gap-2 text-xs">
                    <span className="w-28 shrink-0 truncate text-ink sm:w-36">{p.name} <span className="text-ink-tertiary">{p.position}</span></span>
                    <span className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-border" aria-hidden="true"><span className="absolute inset-y-0 left-0 rounded-full bg-accent" style={{ width: `${pct}%` }} /></span>
                    <span className="w-9 shrink-0 text-right font-mono tabular-nums text-ink-secondary">{pct}%</span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-2 text-xs text-ink-secondary">No player has a real chance of lasting that long.</p>
          )}
          {hint && <p className="mt-3 rounded-r-lg border-l-2 border-accent bg-accent/5 py-2 pl-3 pr-2 text-xs leading-relaxed text-ink-secondary">{hint}</p>}
        </div>
      )}
    </div>
  );
}
