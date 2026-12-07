import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { checkRateLimit } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const rl = checkRateLimit(request, { limit: 60, windowMs: 60_000 });
  if (!rl.allowed) {
    return NextResponse.json({ classYears: [], error: "Too many requests." }, { status: 429 });
  }

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ classYears: [] });

  try {
    const rows = await query<{ class_year: string; updated_at: string }>(
      `SELECT class_year, updated_at FROM custom_boards WHERE user_id = $1 ORDER BY class_year DESC`,
      [user.id]
    );
    return NextResponse.json({
      classYears: rows.map((r) => r.class_year),
      boards: rows.map((r) => ({ classYear: r.class_year, updatedAt: r.updated_at })),
    });
  } catch (err) {
    console.error("[board] Failed to load board class years:", err);
    return NextResponse.json(
      { classYears: [], error: err instanceof Error ? err.message : "Failed to load your boards." },
      { status: 500 }
    );
  }
}
