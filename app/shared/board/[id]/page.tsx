import { notFound } from "next/navigation";
import Link from "next/link";
import { ListOrdered } from "@/components/ui/SiteIcons";
import { Container } from "@/components/layout/Container";
import { SectionIntro } from "@/components/layout/SectionIntro";
import { SchoolLogo } from "@/components/ui/SchoolLogo";
import { getTierColor, getTierTextColor } from "@/lib/tiers";
import { getScoreForFormat, getTierForFormat } from "@/lib/mockDraft";
import { query } from "@/lib/db";
import { getProspects } from "@/lib/googleSheets";
import { isGenerationalScore } from "@/lib/scoreDisplay";

export const dynamic = "force-dynamic";

async function getSharedBoard(id: string) {
  const rows = await query<{ class_year: string; prospect_ids: string[] }>(
    `SELECT class_year, prospect_ids FROM shared_boards WHERE id = $1`,
    [id]
  );
  return rows[0] ?? null;
}

export async function generateMetadata({ params }: { params: { id: string } }) {
  const board = await getSharedBoard(params.id);
  return { title: board ? `${board.class_year} Big Board, Dynasty Database` : "Big Board, Dynasty Database" };
}

export default async function SharedBoardPage({ params }: { params: { id: string } }) {
  const board = await getSharedBoard(params.id);
  if (!board) notFound();

  const allProspects = await getProspects();
  const byId = new Map(allProspects.map((p) => [p.id, p]));
  // Live prospect data (name, score, tier) joined against the frozen
  // ORDER from the moment this was shared — see the table comment in
  // lib/db.ts for why only the order is snapshotted. A prospect that
  // no longer exists in the live dataset (extremely unlikely, but not
  // impossible over a long enough time) is just skipped rather than
  // breaking the whole page.
  const ranked = board.prospect_ids.map((id) => byId.get(id)).filter((p): p is NonNullable<typeof p> => !!p);

  return (
    <main>
      <SectionIntro
        icon={ListOrdered}
        eyebrow={`${board.class_year} Big Board`}
        title="Someone's personal ranking"
        description="A shared, read-only snapshot of someone's board. Superflex scores and tiers reflect the live model, while the player order stays exactly as they left it."
      />
      <section className="py-10">
        <Container className="max-w-2xl">
          <div className="border border-border bg-surface">
            {ranked.map((p, i) => {
              // Boards are built for undrafted classes, so use the same
              // Pre-Draft-aware score and tier the board editor shows
              // (DD Score once a player has been drafted).
              const tier = getTierForFormat(p, "SUPERFLEX", "STANDARD");
              const score = getScoreForFormat(p, "SUPERFLEX", "STANDARD");
              return (
                <Link
                  key={p.id}
                  href={`/players/${p.id}`}
                  prefetch={false}
                  className="flex items-center gap-3 border-t border-l-[3px] border-border px-3 py-2.5 transition-colors duration-150 first:border-t-0 hover:bg-surface-raised active:bg-surface-raised"
                  style={{ borderLeftColor: tier ? getTierColor(tier) : "transparent" }}
                >
                  {/* Same row as the Players list: rank, name, position · school ·
                      tier underneath, score with its DD/PD tag on the right. */}
                  {isGenerationalScore(score) ? (
                    <span className="relative w-7 shrink-0 text-center font-data text-xs font-bold text-gold-text" title="Generational score">
                      {i + 1}
                      <span aria-hidden="true" className="absolute -bottom-1 left-1/2 h-0.5 w-3.5 -translate-x-1/2 rounded-full bg-[#FACC15]" />
                    </span>
                  ) : (
                    <span className="w-7 shrink-0 text-center font-data text-xs text-ink-tertiary">{i + 1}</span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-ink">{p.name}</p>
                    <p className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-ink-tertiary">
                      <span className="shrink-0 font-medium text-ink-secondary">{p.position}</span>
                      {p.school && (
                        <span className="flex min-w-0 items-center gap-1 truncate">
                          · <SchoolLogo url={p.schoolLogoUrl} size={12} /> {p.school}
                        </span>
                      )}
                      {tier && (
                        <span className="shrink-0 font-semibold" style={{ color: getTierTextColor(tier) }}>
                          · {tier}
                        </span>
                      )}
                    </p>
                  </div>
                  <span
                    className="shrink-0 font-data text-base font-bold tabular-nums"
                    style={{ color: tier ? getTierTextColor(tier) : undefined }}
                  >
                    {score?.toFixed(1) ?? "—"}
                    {score !== undefined && <span className="ml-1 text-[11px] font-semibold uppercase text-ink-tertiary">{p.hasDraftData === true ? "DD" : "PD"}</span>}
                  </span>
                </Link>
              );
            })}
          </div>
          <p className="mt-6 text-center text-xs text-ink-tertiary">
            Want to build your own?{" "}
            <Link href="/board" className="text-accent hover:underline">
              Start a Big Board
            </Link>
          </p>
        </Container>
      </section>
    </main>
  );
}
