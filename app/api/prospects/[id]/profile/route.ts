import { NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rateLimit";
import { getSheetSnapshot } from "@/lib/googleSheets";
import { findSimilarProspects } from "@/lib/similarProspects";
import { computeDraftProjection, type DraftProjectionResult } from "@/lib/draftProjection";
import { getCollegeStats } from "@/lib/collegeStats";
import { statsPositionFor } from "@/lib/collegeStatsModel";
import type { LeagueFormat } from "@/lib/ddScore";

export const dynamic = "force-dynamic";

const FORMATS: LeagueFormat[] = ["1QB", "1QB_TEP", "SUPERFLEX", "SUPERFLEX_TEP"];

/**
 * The extra player-page data the Mock Draft player card needs for its
 * Progression / Comps / College Stats / Draft tabs. Built with the exact same
 * functions and the same single sheet snapshot as app/players/[id]/page.tsx,
 * so the numbers always match the full profile.
 */
export async function GET(request: Request, { params }: { params: { id: string } }) {
  const rl = checkRateLimit(request, { limit: 60, windowMs: 60_000 });
  if (!rl.allowed) return NextResponse.json({ error: "Too many requests." }, { status: 429 });

  const url = new URL(request.url);
  const formatParam = url.searchParams.get("format") as LeagueFormat | null;
  const format: LeagueFormat = formatParam && FORMATS.includes(formatParam) ? formatParam : "SUPERFLEX";

  const snapshot = await getSheetSnapshot();
  const all = snapshot.data.prospects;
  const prospect = all.find((p) => p.id === params.id);
  if (!prospect) return NextResponse.json({ error: "Player not found." }, { status: 404 });

  const weights = prospect.position in snapshot.data.subScoreWeights
    ? snapshot.data.subScoreWeights[prospect.position as "QB" | "RB" | "WR" | "TE"]
    : {};
  const similar = findSimilarProspects(prospect, all, weights, 5, format);
  const draftProjectionByFormat = {} as Record<LeagueFormat, DraftProjectionResult>;
  for (const fmt of FORMATS) draftProjectionByFormat[fmt] = computeDraftProjection(prospect, all, fmt);
  const collegeStats = statsPositionFor(prospect.position) ? await getCollegeStats(prospect.id).catch(() => []) : [];

  return NextResponse.json(
    { similar, weights, draftProjectionByFormat, collegeStats },
    { headers: { "Cache-Control": "private, max-age=60" } }
  );
}
