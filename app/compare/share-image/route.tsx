import { ImageResponse } from "next/og";
import { getProspectById } from "@/lib/googleSheets";
import { playerShareDetails } from "@/lib/playerMetadata";
import { loadSiteOgFonts, OG_COLORS } from "@/lib/ogFonts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Side-by-side share card for a two-player comparison. No outbound network calls. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const a = url.searchParams.get("a");
  const b = url.searchParams.get("b");
  const format = url.searchParams.get("format") ?? undefined;
  if (!a || !b) return new Response("Two players required", { status: 400 });
  const [pa, pb] = await Promise.all([getProspectById(a), getProspectById(b)]);
  if (!pa || !pb) return new Response("Prospect not found", { status: 404 });
  const fonts = await loadSiteOgFonts();
  const c = OG_COLORS;
  const side = (p: typeof pa) => {
    const d = playerShareDetails(p, format);
    return (
      <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0, padding: "0 28px" }}>
        <span style={{ display: "flex", fontFamily: "Anton", fontSize: p.name.length > 18 ? 48 : 60, lineHeight: 0.95, textTransform: "uppercase", color: c.ink }}>{p.name}</span>
        <span style={{ display: "flex", marginTop: 12, fontFamily: "IBM Plex Mono", fontSize: 18, textTransform: "uppercase", color: c.inkSecondary }}>{d.identity}</span>
        <span style={{ display: "flex", marginTop: "auto", fontFamily: "Anton", fontSize: 150, lineHeight: 0.85, color: d.color }}>{d.score}</span>
        <span style={{ display: "flex", marginTop: 10, fontFamily: "IBM Plex Mono", fontSize: 16, letterSpacing: "0.2em", textTransform: "uppercase", color: c.inkTertiary }}>{d.stageLabel}{d.tier ? ` · ${d.tier}` : ""}</span>
      </div>
    );
  };
  const da = playerShareDetails(pa, format);
  return new ImageResponse(
    (
      <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", background: c.void, fontFamily: "Inter" }}>
        <div style={{ display: "flex", flexDirection: "column", flex: 1, margin: 40, padding: "40px 28px", background: c.surface, border: `1px solid ${c.border}` }}>
          <div style={{ display: "flex", justifyContent: "space-between", padding: "0 28px" }}>
            <span style={{ display: "flex", fontFamily: "IBM Plex Mono", fontWeight: 700, fontSize: 20, letterSpacing: "0.28em", textTransform: "uppercase", color: c.accent }}>Dynasty Database</span>
            <span style={{ display: "flex", fontFamily: "IBM Plex Mono", fontSize: 18, letterSpacing: "0.1em", textTransform: "uppercase", color: c.inkTertiary }}>{da.formatLabel}</span>
          </div>
          <div style={{ display: "flex", flex: 1, marginTop: 32 }}>
            {side(pa)}
            <div style={{ display: "flex", width: 1, background: c.border }} />
            {side(pb)}
          </div>
        </div>
      </div>
    ),
    { width: 1200, height: 630, fonts, headers: { "Cache-Control": "public, max-age=300, s-maxage=300" } }
  );
}
