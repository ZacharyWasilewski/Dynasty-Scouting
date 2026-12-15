import { SCHOOL_NAMES } from "@/lib/schoolNames";

/**
 * School identity for school-level stats (Analytics → Schools) and the
 * Players table's school filter.
 *
 * The sheet sometimes records one school under two codes ("WF" and "WAKE"),
 * so stats group by a canonical code. Display names come from the shared
 * SCHOOL_NAMES table (read, never modified here), with the names that table
 * doesn't have supplied below. Confirmed by the product owner, Dec 2026.
 */

/** Second codes → the code the school is grouped under. */
const ALIASES: Record<string, string> = {
  WF: "WAKE",
  WISC: "WIS",
  OKST: "OK ST.",
  ULL: "UL",
  "N TEX": "UNT",
  LTU: "LA TECH",
  MON: "MONT",
  SIU: "S ILL",
};

/** Codes that SCHOOL_NAMES doesn't name (mostly smaller programs). */
const EXTRA_NAMES: Record<string, string> = {
  ACU: "Abilene Christian",
  ASH: "Ashland",
  "C ARK": "Central Arkansas",
  "C MIZZ ST.": "Central Missouri State",
  CC: "Coastal Carolina",
  CITADEL: "The Citadel",
  DAYT: "Dayton",
  DEL: "Delaware",
  DRAKE: "Drake",
  "E. ILL": "Eastern Illinois",
  "EC OK": "East Central",
  ELON: "Elon",
  EWU: "Eastern Washington",
  FORD: "Fordham",
  GERMANY: "Germany",
  "GRAM ST.": "Grambling State",
  GVSU: "Grand Valley State",
  HARV: "Harvard",
  IDAHO: "Idaho",
  "ILL ST.": "Illinois State",
  LRU: "Lenoir-Rhyne",
  "MIZZ ST.": "Missouri State",
  "MON ST.": "Montana State",
  MONM: "Monmouth",
  MONT: "Montana",
  "MT UNION": "Mount Union",
  "MURR ST.": "Murray State",
  "N IOWA": "Northern Iowa",
  NHU: "New Hampshire",
  PENN: "Penn",
  "PITT ST.": "Pittsburg State",
  "PORT ST.": "Portland State",
  PRIN: "Princeton",
  RICH: "Richmond",
  "S BAMA": "South Alabama",
  "S ILL": "Southern Illinois",
  "SC ST.": "South Carolina State",
  SEMO: "Southeast Missouri State",
  SOU: "Southern",
  SUU: "Southern Utah",
  SVSU: "Saginaw Valley State",
  TOWSON: "Towson",
  TUL: "Tulane",
  UTC: "Chattanooga",
  UTM: "UT Martin",
  "VA ST.": "Virginia State",
  "W&M": "William & Mary",
  "W. BAMA": "West Alabama",
  "WEBER ST.": "Weber State",
  WTAMU: "West Texas A&M",
  YALE: "Yale",
  YSU: "Youngstown State",
};

/** SCHOOL_NAMES is lower case; these don't title-case cleanly. */
const CASING: Record<string, string> = {
  byu: "BYU",
  lsu: "LSU",
  "nc state": "NC State",
  smu: "SMU",
  tcu: "TCU",
  "texas a&m": "Texas A&M",
  uab: "UAB",
  ucf: "UCF",
  ucla: "UCLA",
  uconn: "UConn",
  "ul monroe": "UL Monroe",
  unlv: "UNLV",
  usc: "USC",
  utep: "UTEP",
  utsa: "UTSA",
  "miami oh": "Miami (OH)",
};

function titleCase(name: string): string {
  return CASING[name] ?? name.replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

/** The code a school's stats are grouped under, or "" when there is none. */
export function canonicalSchool(code: string | undefined | null): string {
  const c = (code ?? "").trim().toUpperCase();
  return ALIASES[c] ?? c;
}

/** Every raw code that groups under the same school as `code` (itself included). */
export function schoolCodes(code: string | undefined | null): string[] {
  const canonical = canonicalSchool(code);
  if (!canonical) return [];
  return [canonical, ...Object.keys(ALIASES).filter((k) => ALIASES[k] === canonical)];
}

/** The school's full name, falling back to its code when it isn't known. */
export function schoolDisplayName(code: string | undefined | null): string {
  const canonical = canonicalSchool(code);
  if (!canonical) return "Unknown";
  const shared = SCHOOL_NAMES[canonical];
  if (shared) return titleCase(shared);
  return EXTRA_NAMES[canonical] ?? canonical;
}
