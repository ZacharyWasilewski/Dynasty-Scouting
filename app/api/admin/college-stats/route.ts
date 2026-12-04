import { NextResponse } from "next/server";
import { getCurrentUser, isAdminUser } from "@/lib/auth";
import { getProspects } from "@/lib/googleSheets";
import { cancelSweep, getSweepProgress, getSweepSamples, getSweepSummary, probePlayer, startSweep, type SweepTarget } from "@/lib/collegeStats";
import { statsPositionFor } from "@/lib/collegeStatsModel";
import { checkRateLimit } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

// Same convention as /api/admin/refresh: a non-admin gets the same 404 an
// unknown route would, never a 401/403 that confirms this one exists.
async function guard(): Promise<NextResponse | null> {
  const user = await getCurrentUser();
  return isAdminUser(user) ? null : NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function GET() {
  const denied = await guard();
  if (denied) return denied;
  return NextResponse.json({ progress: getSweepProgress(), summary: await getSweepSummary(), samples: await getSweepSamples() });
}

export async function POST(request: Request) {
  const denied = await guard();
  if (denied) return denied;
  const rl = checkRateLimit(request, { limit: 30, windowMs: 60_000 });
  if (!rl.allowed) return NextResponse.json({ error: "Too many requests. Wait a moment." }, { status: 429 });

  let body: { action?: string; force?: boolean; draftClass?: string; id?: string } = {};
  try { body = await request.json(); } catch { /* empty body */ }

  const prospects = await getProspects();
  const toTarget = (p: (typeof prospects)[number]): SweepTarget => ({ id: p.id, name: p.name, position: p.position, school: p.school, draftClass: p.draftClass });

  if (body.action === "cancel") {
    cancelSweep();
    return NextResponse.json({ ok: true });
  }
  if (body.action === "probe") {
    const p = prospects.find((x) => x.id === body.id);
    if (!p) return NextResponse.json({ error: "Unknown player id." }, { status: 400 });
    return NextResponse.json({ player: p.name, school: p.school, result: await probePlayer(toTarget(p)) });
  }
  if (body.action === "start") {
    // Stats layouts exist for QB / RB / WR / TE (FB counts as RB).
    const eligible = prospects.filter((p) => statsPositionFor(p.position) !== null && (!body.draftClass || p.draftClass === body.draftClass));
    const result = await startSweep(eligible.map(toTarget), { force: Boolean(body.force) });
    return NextResponse.json({ ...result, eligible: eligible.length });
  }
  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
