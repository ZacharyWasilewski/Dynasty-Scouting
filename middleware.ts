import { NextResponse, type NextRequest } from "next/server";

// Player ids are lower-case. A link typed or pasted in another case
// (/players/JAYDEN-DANIELS-2024) is sent to the real page instead of a
// "not found" that still answers 200 because the page had begun streaming.
export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const lower = pathname.toLowerCase();
  if (lower === pathname) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = lower;
  url.search = search;
  return NextResponse.redirect(url, 308);
}

export const config = {
  matcher: ["/players/:id+"],
};
