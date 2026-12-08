/**
 * School abbreviations used in the sheet -> the school name ESPN prints in a
 * player's search-result subtitle (e.g. "Ohio State Buckeyes"). Used only to
 * break ties when several college players share a name and position.
 */
export const SCHOOL_NAMES: Record<string, string> = {
  ARI: "arizona", ARK: "arkansas", ASU: "arizona state", AUB: "auburn", BAMA: "alabama", BAY: "baylor",
  BC: "boston college", BSU: "boise state", BYU: "byu", CAL: "california", CIN: "cincinnati", CLEM: "clemson",
  COL: "colorado", CUSE: "syracuse", DUKE: "duke", ECU: "east carolina", FLA: "florida", "FRES ST.": "fresno state",
  FSU: "florida state", "GA ST.": "georgia state", "GA TECH": "georgia tech", HOU: "houston", ILL: "illinois",
  IOWA: "iowa", ISU: "iowa state", IU: "indiana", KAN: "kansas", KSU: "kansas state", "LA TECH": "louisiana tech",
  LIB: "liberty", LOU: "louisville", LSU: "lsu", MARY: "maryland", MEM: "memphis", MIA: "miami",
  MICH: "michigan", MINN: "minnesota", MISS: "ole miss", "MISS ST.": "mississippi state", MIZZ: "missouri",
  NAVY: "navy", "NC ST.": "nc state", ND: "notre dame", NDSU: "north dakota state", NEB: "nebraska",
  NW: "northwestern", "OK ST.": "oklahoma state", ORE: "oregon", OSU: "ohio state", OU: "oklahoma",
  PITT: "pittsburgh", PSU: "penn state", PUR: "purdue", RUT: "rutgers", SC: "south carolina", SMU: "smu",
  STAN: "stanford", TAMU: "texas a&m", TCU: "tcu", TEM: "temple", TENN: "tennessee", TEX: "texas",
  TOL: "toledo", TTU: "texas tech", UAB: "uab", UCF: "ucf", UCLA: "ucla", UCONN: "uconn", UGA: "georgia",
  UK: "kentucky", UNC: "north carolina", UNLV: "unlv", UNT: "north texas", USC: "usc", UTAH: "utah",
  UTSA: "utsa", "VA TECH": "virginia tech", VAN: "vanderbilt", WAKE: "wake forest", WASH: "washington",
  WF: "wake forest", WIS: "wisconsin", WVU: "west virginia",
  UVA: "virginia", WISC: "wisconsin", WSU: "washington state", MSU: "michigan state", "ORE ST.": "oregon state",
  SDSU: "san diego state", SJSU: "san jose state", USF: "south florida", HAW: "hawaii", TULSA: "tulsa",
  RICE: "rice", NEV: "nevada", MTSU: "middle tennessee", WKU: "western kentucky", WMU: "western michigan",
  EMU: "eastern michigan", CMU: "central michigan", NIU: "northern illinois", "BALL ST.": "ball state",
  BGSU: "bowling green", BUF: "buffalo", "KENT ST.": "kent state", OHIO: "ohio", UMASS: "massachusetts",
  ODU: "old dominion", FAU: "florida atlantic", FIU: "florida international", "APP ST.": "app state",
  CHAR: "charlotte", "GA SO.": "georgia southern", JMU: "james madison", "JAX ST.": "jacksonville state",
  ULL: "louisiana", UL: "louisiana", ULM: "ul monroe", "SO MISS": "southern miss", "MIAMI OH": "miami oh",
  "N TEX": "north texas", UTEP: "utep", SAM: "sam houston", WYO: "wyoming", "NM ST.": "new mexico state",
  USU: "utah state", CSU: "colorado state", TROY: "troy", MARSH: "marshall", OKST: "oklahoma state",
};

/** Names that share a prefix with one above; only used so the longest-prefix rule can tell them apart. */
const EXTRA_NAMES = [
  "south dakota state", "san diego", "tulane", "northern iowa", "western illinois", "southern illinois", "eastern illinois", "illinois state", "arkansas state", "missouri state", "northwestern state",
  "michigan state", "miami oh", "miami ohio", "ohio", "oregon state", "utah state", "washington state",
  "southern miss", "usf", "south florida", "georgia southern", "north carolina a&t", "north carolina central",
  "texas state", "texas san antonio", "kansas city", "iowa western", "arizona western", "boston university",
  // So "Alabama"/"Tennessee"/"South Carolina" searches aren't mistaken for these.
  "alabama state", "alabama a and m", "tennessee state", "tennessee tech", "south carolina state",
];

const norm = (s: string): string =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/['\u2019]/g, "").toLowerCase().replace(/\([^)]*\)/g, (m) => m.replace(/[^a-z]/g, "")).replace(/&/g, " and ").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

const ALL_NAMES = [...new Set([...Object.values(SCHOOL_NAMES), ...EXTRA_NAMES])].map((n) => norm(n)).sort((a, b) => b.length - a.length);

/**
 * true  -> the subtitle names this school
 * false -> the subtitle names a different school
 * null  -> unknown school, or a subtitle we can't read; callers must not use it to decide
 */
export function schoolMatchesSubtitle(schoolAbbreviation: string | undefined, subtitle: string | undefined): boolean | null {
  if (!schoolAbbreviation || !subtitle) return null;
  const target = SCHOOL_NAMES[schoolAbbreviation.toUpperCase()];
  if (!target) return null;
  const sub = norm(subtitle);
  if (!sub) return null;
  const targetNorm = norm(target);
  // The longest known school name that prefixes the subtitle is the school it names.
  const best = ALL_NAMES.find((n) => sub === n || sub.startsWith(n + " "));
  if (!best) return null;
  return best === targetNorm;
}
