import type { Prospect } from "@/types/prospect";

/**
 * Model-vs-market gap. "Market" here means FantasyCalc's dynasty value rank,
 * which FantasyCalc derives from completed fantasy trades. It is not rookie
 * ADP, an expert consensus or projected draft capital.
 *
 * Within each draft class, only prospects that both have a DD score and a
 * FantasyCalc value are compared, and each side is re-ranked 1..N inside that
 * shared pool. gap = market rank - DD rank, so a positive gap means DD ranks
 * the player higher than the market does.
 */
export interface MarketGap {
  gap: number;
  ddRank: number;
  marketRank: number;
  pool: number;
}

export const MIN_MARKET_POOL = 8;

export function normalizeMarketName(name: string): string {
  return name
    .replace(/[®™]/g, "")
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export interface MarketEntry {
  sourceRank: number;
}

export function computeMarketGaps(
  prospects: Prospect[],
  market: Record<string, MarketEntry>,
  scoreFor: (p: Prospect) => number | undefined,
): Map<string, MarketGap> {
  const out = new Map<string, MarketGap>();
  const byClass = new Map<string, { p: Prospect; score: number; src: number }[]>();
  for (const p of prospects) {
    const entry = market[normalizeMarketName(p.name)];
    const score = scoreFor(p);
    if (!entry || score === undefined || !p.draftClass) continue;
    const list = byClass.get(p.draftClass) ?? [];
    list.push({ p, score, src: entry.sourceRank });
    byClass.set(p.draftClass, list);
  }
  for (const list of byClass.values()) {
    if (list.length < MIN_MARKET_POOL) continue;
    const dd = [...list].sort((a, b) => b.score - a.score || a.p.name.localeCompare(b.p.name));
    const mk = [...list].sort((a, b) => a.src - b.src || a.p.name.localeCompare(b.p.name));
    const ddRank = new Map(dd.map((r, i) => [r.p.id, i + 1]));
    const mkRank = new Map(mk.map((r, i) => [r.p.id, i + 1]));
    for (const r of list) {
      const d = ddRank.get(r.p.id) as number;
      const m = mkRank.get(r.p.id) as number;
      out.set(r.p.id, { gap: m - d, ddRank: d, marketRank: m, pool: list.length });
    }
  }
  return out;
}

export function marketKeyForFormat(format: "1QB" | "1QB_TEP" | "SUPERFLEX" | "SUPERFLEX_TEP"): string {
  switch (format) {
    case "1QB": return "FC_1QB_STANDARD";
    case "1QB_TEP": return "FC_1QB_TE_PLUS";
    case "SUPERFLEX": return "FC_SF_STANDARD";
    case "SUPERFLEX_TEP": return "FC_SF_TE_PLUS";
  }
}
