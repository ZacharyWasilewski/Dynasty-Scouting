import Link from "next/link";
import { BookOpen } from "@/components/ui/SiteIcons";
import { Container } from "@/components/layout/Container";
import { SectionIntro } from "@/components/layout/SectionIntro";
import { DD_TIER_DEFINITIONS, getTierTextColor } from "@/lib/tiers";

export const metadata = {
  title: "Glossary, Dynasty Database",
  description: "Quick definitions for the terms used across Dynasty Database.",
};

// Descriptive text only — name/min/color come from DD_TIER_DEFINITIONS
// (lib/tiers.ts) directly, matched up below by tier name. This used
// to be a second, fully hardcoded copy of the tier list, which meant
// a real threshold or color change in lib/tiers.ts would silently
// never reach this page.
const TIER_BLURBS: Record<string, string> = {
  Elite: "The rarest grade on the site, reserved for truly elite prospects.",
  "Blue Chip": "A clear top-tier prospect, just short of Elite.",
  Starter: "A strong fantasy prospect grade; not a guarantee of an NFL starting role.",
  Flex: "The middle of the pack, a solid player with real flex appeal.",
  "Upside Shot": "Lower floor, but real athletic or situational upside.",
  Bench: "Likely a rotational or backup-caliber player.",
  "Taxi Squad": "A long-shot outcome, worth a deep stash but not much more.",
  "Roster Clogger": "The lowest model tier for expected fantasy impact.",
};

const TERMS: { term: string; blurb: string }[] = [
  { term: "Raw Score", blurb: "Quantitative prospect metrics before projected draft capital, actual draft position, or qualitative opportunity. Available inputs vary by position." },
  {
    term: "DD Score",
    blurb:
      "The site's primary 0–100 grade for drafted players. It is calibrated against real historical outcomes, not just measurables or draft capital.",
  },
  {
    term: "Pre-Draft Score",
    blurb:
      "The equivalent grade for a prospect who has not been drafted yet. The profile switches to a DD Score once the player is drafted, so the two scores are different stages of the same evaluation.",
  },
  {
    term: "Positional Score",
    blurb: "The weighted sum of a player's position-specific profile metrics, before calibration against historical outcomes. It is the core input to the DD Score.",
  },
  {
    term: "O.I.S.",
    blurb: "Opportunity-Independent Score — the quantitative evaluation without qualitative opportunity. It helps separate prospect signal from the role a player eventually earns.",
  },
  {
    term: "Draft Capital",
    blurb: "The player's actual NFL draft position. It is post-draft information and should not be confused with a pre-draft evaluation.",
  },
  {
    term: "Opportunity",
    blurb: "A qualitative read of the player's landing spot, set on draft night from the team's roster, depth chart and contract situation at the position. It is never revised using later NFL results, and it is distinct from the prospect's underlying college signals.",
  },
  {
    term: "Tier",
    blurb: "A plain-language label for a range of DD Scores or Pre-Draft Scores. See the full list below.",
  },
  {
    term: "Early-Career Outcome",
    blurb: "How a drafted player's first three to four NFL seasons went in fantasy terms, best to worst: Superstar, Stud, Multi-Year Starter, One-Year Starter, Role Player, Bench Player, Bust. One-Year Starter or better is a hit; Bench Player and Bust are misses; Role Player is a push. “After 2 seasons” means the window is still open and a miss can still become a hit. Too Early means not enough seasons yet.",
  },
  {
    term: "Community Rank",
    blurb: "An alternate ranking sourced from FantasyCalc's dynasty values, which FantasyCalc derives from completed fantasy trades. It is shown for comparison alongside the model's own rank.",
  },
  {
    term: "Team Sync Grade",
    blurb:
      "A letter grade for your entire synced roster, based on total dynasty value and your draft picks compared with the other real teams in your league. The 50th percentile lands in the C range because the grade is relative to your league, not an absolute score.",
  },
  {
    term: "Need (Team Sync)",
    blurb: "A position where your synced team ranks below the 66th percentile in its league, meaning it is a real weakness rather than simply below average.",
  },
  {
    term: "Pick Tier (Early / Mid / Late)",
    blurb:
      "The early, middle, or late third of a draft round, based on the record that determines the pick's slot. The league's worst team owns the Early picks in that round.",
  },
];

export default function GlossaryPage() {
  return (
    <main>
      <SectionIntro
        variant="utility"
        icon={BookOpen}
        eyebrow="Reference"
        title="Glossary"
        description="Quick definitions for the terms used across the site. For a full breakdown of how the model works, see the Methodology page."
      >
        <Link href="/methodology" className="relative after:absolute after:-inset-y-2.5 after:inset-x-0 after:content-[''] inline-block text-sm font-medium text-accent hover:underline">
          Read the full methodology →
        </Link>
      </SectionIntro>

      <section className="py-8 sm:py-14">
        <Container>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {TERMS.map((t) => (
              <div key={t.term} className="rounded-lg border border-border bg-surface px-5 py-4">
                <p className="font-display text-base font-semibold text-ink">{t.term}</p>
                <p className="mt-1 text-sm leading-relaxed text-ink-secondary">{t.blurb}</p>
              </div>
            ))}
          </div>

          <h2 className="mt-8 font-display text-2xl font-semibold tracking-tightest text-ink sm:mt-12">The 8 tiers</h2>
          <p className="mt-2 text-sm text-ink-tertiary">Highest to lowest. Every tier badge on the site uses these same colors.</p>

          {/* Same proportional spectrum device used on the homepage
             , reused rather than re-invented, and pulling directly
              from DD_TIER_DEFINITIONS rather than a second hardcoded
              copy of it. */}
          <div className="mt-4 flex h-10 w-full overflow-hidden rounded-lg">
            {DD_TIER_DEFINITIONS.map((tier, i) => {
              const max = i === 0 ? 100 : DD_TIER_DEFINITIONS[i - 1]!.min;
              return (
                <div
                  key={tier.name}
                  className="h-full"
                  style={{ flexGrow: max - tier.min, flexBasis: 0, backgroundColor: tier.color }}
                  title={`${tier.name}, ${tier.min}+`}
                />
              );
            })}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {DD_TIER_DEFINITIONS.map((t) => (
              <div key={t.name} className="flex items-center gap-3 rounded-lg border border-border bg-surface px-5 py-3">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: t.color }} />
                <div className="min-w-0">
                  <p className="text-sm font-semibold" style={{ color: getTierTextColor(t.name) }}>{t.name} <span className="font-data text-xs text-ink-tertiary">{t.min}+</span></p>
                  <p className="mt-0.5 text-xs text-ink-tertiary">{TIER_BLURBS[t.name]}</p>
                </div>
              </div>
            ))}
          </div>
        </Container>
      </section>
    </main>
  );
}
