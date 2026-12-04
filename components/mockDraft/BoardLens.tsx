"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { Prospect } from "@/types/prospect";
import { formatPick, type MockPick } from "@/lib/mockDraft";
import { useAuth } from "@/components/auth/AuthProvider";

/**
 * Post-draft check against the user's own Big Board: for each of their picks,
 * where the player sat on their board and which higher-ranked board player
 * was still available. Shown only for signed-in users who have a saved board
 * for this class; otherwise it stays out of the way.
 */
export function BoardLens({
  classYear,
  teams,
  picks,
  prospectById,
}: {
  classYear: string;
  teams: number;
  picks: MockPick[];
  prospectById: Map<string, Prospect>;
}) {
  const { user } = useAuth();
  const [boardIds, setBoardIds] = useState<string[] | null | undefined>(undefined);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    fetch(`/api/board/${classYear}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("load failed"))))
      .then((d: { prospectIds: string[] | null }) => { if (!cancelled) setBoardIds(Array.isArray(d.prospectIds) && d.prospectIds.length > 0 ? d.prospectIds : null); })
      .catch(() => { if (!cancelled) setBoardIds(null); });
    return () => { cancelled = true; };
  }, [user, classYear]);

  const rows = useMemo(() => {
    if (!boardIds) return [];
    const boardRank = new Map(boardIds.map((id, i) => [id, i + 1]));
    const ordered = [...picks].sort((a, b) => a.overall - b.overall);
    const taken = new Set<string>();
    const out: { overall: number; player: Prospect; rank?: number; bestAvailable?: { player: Prospect; rank: number } }[] = [];
    for (const pick of ordered) {
      if (pick.userPick) {
        const player = prospectById.get(pick.playerId);
        if (player) {
          const rank = boardRank.get(player.id);
          const bestId = boardIds.find((id) => !taken.has(id) && prospectById.has(id));
          const best = bestId ? prospectById.get(bestId) : undefined;
          const bestRank = bestId ? boardRank.get(bestId) : undefined;
          out.push({
            overall: pick.overall,
            player,
            rank,
            bestAvailable: best && bestRank !== undefined && bestId !== player.id && (rank === undefined || bestRank < rank) ? { player: best, rank: bestRank } : undefined,
          });
        }
      }
      taken.add(pick.playerId);
    }
    return out;
  }, [boardIds, picks, prospectById]);

  if (!user) return null;
  if (boardIds === undefined) return null;
  if (boardIds === null) {
    return (
      <div className="mt-4 border border-border bg-surface p-4 text-xs text-ink-secondary">
        Build a <Link href={`/board/${classYear}`} className="text-accent hover:underline">{classYear} Big Board</Link> to see how this draft compares with your own rankings.
      </div>
    );
  }
  if (rows.length === 0) return null;

  return (
    <div className="mt-4 border border-border bg-surface p-4">
      <p className="font-headline text-sm uppercase text-accent">Versus your Big Board</p>
      <ul className="mt-3 divide-y divide-border">
        {rows.map((r) => (
          <li key={r.overall} className="py-2.5 text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-ink"><span className="font-mono text-xs text-ink-tertiary">{formatPick(r.overall, teams)}</span> {r.player.name}</span>
              <span className="shrink-0 font-mono text-xs text-ink-secondary">{r.rank ? `Your #${r.rank}` : "Not on your board"}</span>
            </div>
            {r.bestAvailable && (
              <p className="mt-1 text-xs text-ink-tertiary">
                Your #{r.bestAvailable.rank}, {r.bestAvailable.player.name}, was still available.
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
