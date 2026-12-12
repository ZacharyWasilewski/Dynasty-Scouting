import { STATS_COLUMNS, careerTotals, dropSeasonTotalRows, type CollegeSeasonRow, type StatsPosition } from "@/lib/collegeStatsModel";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { SCHOOL_NAMES } from "@/lib/schoolNames";

const TWO_WORD_MASCOTS = new Set([
  "horned frogs", "crimson tide", "fighting irish", "red raiders", "golden eagles", "blue devils", "yellow jackets", "mean green",
  "green wave", "rainbow warriors", "scarlet knights", "nittany lions", "tar heels", "demon deacons", "wolf pack", "sun devils",
  "black knights", "golden gophers", "golden bears", "golden flashes", "golden hurricane", "red storm", "fighting illini", "blue hens",
  "red wolves", "red hawks", "blue raiders", "ragin cajuns", "thundering herd", "mountain hawks", "river hawks", "flying dutchmen",
  "razorbacks", "blue jays", "big green", "black bears", "gray wolves", "sea hawks", "war eagles", "fighting hawks", "purple eagles",
  "fighting camels", "golden lions", "crimson hawks", "green hornets", "orange men", "mountain lions", "blue demons", "red foxes",
  "great danes", "bald eagles", "yellow jackets", "delta devils", "fighting saints", "wild cats", "blue hose", "big red", "tigers cats",
]);
const ONE_WORD_MASCOTS = new Set([
  "vandals", "wildcats", "bulldogs", "tigers", "bears", "bruins", "buckeyes", "badgers", "boilermakers", "broncos", "cardinals", "cougars",
  "cowboys", "ducks", "eagles", "falcons", "gators", "hawkeyes", "hokies", "hoosiers", "huskies", "jayhawks", "knights", "longhorns",
  "midshipmen", "miners", "mountaineers", "aggies", "owls", "panthers", "rebels", "seminoles", "sooners", "spartans", "terrapins",
  "trojans", "utes", "volunteers", "vols", "wolverines", "wolfpack", "commodores", "gamecocks", "orange", "hurricanes", "cyclones",
  "cavaliers", "hoyas", "pirates", "rams", "rockets", "zips", "bobcats", "bearcats", "bison", "blazers", "chippewas", "cardinal",
  "cornhuskers", "huskers", "colonels", "cowgirls", "dukes", "49ers", "flames", "friars", "grizzlies", "hornets", "huskies",
  "lancers", "lobos", "lumberjacks", "matadors", "mavericks", "minutemen", "monarchs", "mustangs", "norse", "paladins", "patriots",
  "penguins", "phoenix", "raiders", "ramblers", "ravens", "redhawks", "roadrunners", "salukis", "seawolves", "skyhawks", "spiders",
  "tribe", "toreros", "vikings", "warhawks", "warriors", "wolves", "yellowjackets", "anteaters", "aztecs", "beavers", "billikens",
  "bluejays", "buccaneers", "camels", "catamounts", "chanticleers", "cougar", "crusaders", "dragons", "explorers", "gaels", "govs",
  "governors", "greyhounds", "highlanders", "hilltoppers", "hornet", "jaguars", "jackrabbits", "lakers", "leathernecks", "lions",
  "mocs", "musketeers", "nighthawks", "peacocks", "pioneers", "retrievers", "saints", "seahawks", "sharks", "tars",
  "thunderbirds", "titans", "tommies", "tritons", "zags", "bengals", "pack", "rattlers", "braves",
  "bulls", "cadets", "demons", "devils", "gophers", "bearkats", "fightin", "hatters", "blackbirds", "jaspers", "peacocks", "stags",
]);

const squashName = (n: string) => n.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Reverse of SCHOOL_NAMES: "arizonastate" -> "ASU". First abbreviation listed wins. */
const ABBREVIATION_BY_NAME: Map<string, string> = (() => {
  const m = new Map<string, string>();
  for (const [abbr, name] of Object.entries(SCHOOL_NAMES)) if (!m.has(squashName(name))) m.set(squashName(name), abbr);
  return m;
})();

/** The site's own abbreviation for a season's school, falling back to the plain school name. */
function schoolLabel(slug: string | undefined, prospectSchool: string | undefined): string {
  const plain = prettyTeam(slug);
  if (!plain) return prospectSchool ?? "";
  const key = squashName(plain);
  if (prospectSchool && SCHOOL_NAMES[prospectSchool] && squashName(SCHOOL_NAMES[prospectSchool]!) === key) return prospectSchool;
  return ABBREVIATION_BY_NAME.get(key) ?? plain;
}

/** Ensures only the school name shows: drops a trailing mascot ("Idaho Vandals" -> "Idaho"). */
function prettyTeam(slug: string | undefined): string {
  if (!slug) return "";
  let words = slug.split("-").filter(Boolean);
  if (words.length > 2 && TWO_WORD_MASCOTS.has(words.slice(-2).join(" ").toLowerCase())) words = words.slice(0, -2);
  else if (words.length > 1 && TWO_WORD_MASCOTS.has(words.slice(-2).join(" ").toLowerCase()) && words.length === 2) words = words.slice(0, -2);
  else if (words.length > 1 && ONE_WORD_MASCOTS.has(words[words.length - 1]!.toLowerCase())) words = words.slice(0, -1);
  if (words.length === 0) return "";
  return words.map((w) => (w.length <= 3 ? w.toUpperCase() : w[0]!.toUpperCase() + w.slice(1))).join(" ");
}

/**
 * One table for a player's whole college career: a row per season, then a
 * career row. Columns depend on the position (see STATS_COLUMNS). On phones the
 * Year and School columns stay put while the stat columns scroll sideways.
 */
export function CollegeStatsTable({ rows: allRows, position, school }: { rows: CollegeSeasonRow[]; position: StatsPosition; school?: string }) {
  const rows = dropSeasonTotalRows(allRows);
  const columns = STATS_COLUMNS[position];
  const career = careerTotals(rows);
  const teams = new Set(rows.map((r) => r.teamId ?? r.team ?? ""));
  const multiTeam = teams.size > 1;
  const showCareer = rows.length > 1;

  const head = "whitespace-nowrap px-2.5 py-2 text-right font-mono text-xs font-medium uppercase tracking-wide text-ink-tertiary sm:text-[11px]";
  const cell = "px-2.5 py-2.5 text-right tabular-nums";

  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-surface">
      <table className="w-full min-w-[520px] border-collapse text-sm">
        <thead>
          <tr className="bg-void/60">
            <th scope="col" className={cn(head, "sticky left-0 z-10 bg-surface text-left")}>Year</th>
            <th scope="col" className={cn(head, "text-left")}>School</th>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={cn(head, c.groupStart && "border-l border-border")}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={`${r.season}-${r.teamId ?? r.team ?? ""}`} className="border-t border-border">
              <td className="sticky left-0 z-10 bg-surface px-2.5 py-2.5 text-left font-medium text-ink">{r.season}</td>
              <td className="whitespace-nowrap px-2.5 py-2.5 text-left text-ink-secondary">{(() => {
                const label = multiTeam ? schoolLabel(r.team, school) : school || schoolLabel(r.team, school);
                return label ? <Link href={`/players?school=${encodeURIComponent(label)}`} prefetch={false} className="underline-offset-2 hover:text-accent hover:underline">{label}</Link> : null;
              })()}</td>
              {columns.map((c) => {
                const v = c.value(r);
                return <td key={c.key} className={cn(cell, "text-ink", c.groupStart && "border-l border-border")}>{v === undefined ? "—" : c.format(v)}</td>;
              })}
            </tr>
          ))}
          {showCareer && (
            <tr className="border-t border-border-strong bg-void/60 font-semibold">
              <td className="sticky left-0 z-10 bg-surface-raised px-2.5 py-2.5 text-left text-ink">Career</td>
              <td className="px-2.5 py-2.5" />
              {columns.map((c) => {
                const v = c.value(career);
                return <td key={c.key} className={cn(cell, "text-ink", c.groupStart && "border-l border-border")}>{v === undefined ? "—" : c.format(v)}</td>;
              })}
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
