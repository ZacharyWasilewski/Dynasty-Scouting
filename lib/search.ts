import { SCHOOL_NAMES } from "./schoolNames";

// One search matcher for every player search on the site. Matching ignores
// case, accents, both kinds of apostrophe, periods and hyphens, so "jamarr",
// "ja’marr" (what an iPhone types), "smith njigba" and "st brown" all find
// their player. Schools match by sheet abbreviation or full name.

/** Lower-case, accent-free, punctuation-free, single-spaced. */
export function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['‘’`.]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const compact = (value: string) => value.replace(/ /g, "");

/** True when normalized `query` appears in `text`, with or without spaces. */
export function textMatches(text: string | undefined | null, normalizedQuery: string): boolean {
  if (!normalizedQuery) return true;
  if (!text) return false;
  const t = normalizeSearch(text);
  return t.includes(normalizedQuery) || compact(t).includes(compact(normalizedQuery));
}

/** Full school name for a sheet abbreviation, when known. */
export function schoolFullName(abbreviation: string | undefined): string | undefined {
  return abbreviation ? SCHOOL_NAMES[abbreviation.toUpperCase()] : undefined;
}

export interface SearchablePlayer {
  name: string;
  school?: string;
  position?: string;
}

/**
 * How well a player matches, or 0 for no match: the query starts the first
 * name or any later part of the name (3), the name contains it (2), school or
 * position matches (1). Equal scores are ordered by the caller (by rank), so
 * "chase" lists Ja'Marr Chase ahead of lower-ranked players named Chase.
 * Pass `fields` to limit what is searched.
 */
export function playerMatchScore(p: SearchablePlayer, query: string, fields: ("school" | "position")[] = ["school"]): number {
  const q = normalizeSearch(query);
  if (!q) return 0;
  const name = normalizeSearch(p.name);
  if (name.startsWith(q) || compact(name).startsWith(compact(q))) return 3;
  const words = name.split(" ");
  if (words.some((_, i) => i > 0 && words.slice(i).join(" ").startsWith(q))) return 3;
  if (textMatches(p.name, q)) return 2;
  if (fields.includes("school") && (textMatches(p.school, q) || textMatches(schoolFullName(p.school), q))) return 1;
  if (fields.includes("position") && p.position && normalizeSearch(p.position) === q) return 1;
  return 0;
}

/** Whether a player matches the query at all (an empty query matches everyone). */
export function playerMatches(p: SearchablePlayer, query: string, fields?: ("school" | "position")[]): boolean {
  return !normalizeSearch(query) || playerMatchScore(p, query, fields) > 0;
}
