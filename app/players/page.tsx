import { Users } from "@/components/ui/SiteIcons";
import { Container } from "@/components/layout/Container";
import { RankingsPageContent } from "@/components/rankings/RankingsPageContent";
import { getSheetSnapshot } from "@/lib/googleSheets";
import { listProspects } from "@/lib/listProspect";
import { buildRankingsPreview, parseRankingsUrlState, tierCountsByFormat } from "@/lib/rankingsQuery";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export const metadata = {
  title: "Player Rankings, Dynasty Database",
};

export default async function PlayersPage({
  searchParams,
}: {
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const snapshot = await getSheetSnapshot();
  // Only the requested page goes into the HTML; the table loads the full
  // (slim) list from /api/prospects?view=list right after. The preview is
  // built from the same slim rows with the table's own filter/sort code.
  const prospects = listProspects(snapshot.data.prospects);
  const param = (key: string): string | null => {
    const v = searchParams[key];
    return typeof v === "string" ? v : Array.isArray(v) ? (v[0] ?? null) : null;
  };
  const preview = buildRankingsPreview(prospects, parseRankingsUrlState(param));
  const serverTierCounts = tierCountsByFormat(prospects);

  return (
    <main>
      <section className="bg-surface">
        <Container className="pt-8 sm:pt-10">
          <div className="flex items-start gap-3">
            <span className="mt-1 flex h-9 w-9 shrink-0 items-center justify-center border border-accent/40 bg-accent/10 text-accent">
              <Users className="h-4 w-4" strokeWidth={1.75} />
            </span>
            <div>
              <span className="font-headline text-sm uppercase text-accent">
                Full Database
              </span>
              <h1 className="mt-1 font-headline text-4xl uppercase leading-[0.95] tracking-tight text-ink sm:text-6xl">
                Prospect Rankings
              </h1>
            </div>
          </div>
        </Container>
      </section>

      {/* Everything below the title is format-dependent (the tier
          hierarchy chart and the rankings table itself), which means
          it has to live in a client component that owns the shared
          format state, see RankingsPageContent's own comment for
          the two real bugs this fixes (a static chart that never
          matched the live table below it, and devy prospects
          silently corrupting a chart meant to represent DD Score
          tiers specifically). */}
      <RankingsPageContent preview={preview} serverTierCounts={serverTierCounts} version={snapshot.version} />
    </main>
  );
}
