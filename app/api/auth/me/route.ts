import { NextResponse } from "next/server";
import { getCurrentUser, isAdminUser, SESSION_COOKIE } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  // Hits the database on every call and is reachable without being
  // logged in, which makes it the cheapest endpoint here to hammer.
  // Generous limit — the client legitimately calls this on load and
  // after any auth change, so this only ever catches a scripted loop.
  // Signed-in requests are budgeted per session, not per IP: many people can
  // share one address (campus or office Wi-Fi), and a 429 here would make a
  // signed-in user look signed out.
  const session = request.headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`))?.[1];
  // The per-IP ceiling stays (higher when a cookie is present) so invented
  // cookies can't be used to get unlimited database calls.
  const ipLimit = checkRateLimit(request, { limit: session ? 300 : 60, windowMs: 60_000 });
  const sessionLimit = session ? checkRateLimit(request, { limit: 120, windowMs: 60_000, key: `session:${session.slice(0, 32)}` }) : ipLimit;
  if (!ipLimit.allowed || !sessionLimit.allowed) {
    return NextResponse.json({ user: null, error: "Too many requests." }, { status: 429 });
  }

  const user = await getCurrentUser();
  return NextResponse.json({ user: user ? { ...user, isAdmin: isAdminUser(user) } : null });
}
