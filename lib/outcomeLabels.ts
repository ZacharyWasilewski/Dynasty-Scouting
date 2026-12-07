// Career outcomes are stored in the sheet as short codes ("1YS (3)", "BUST (2)").
// These turn them into the words shown on the site.

const OUTCOME_NAMES: Record<string, string> = {
  superstar: "Superstar",
  stud: "Stud",
  mys: "Multi-Year Starter",
  "1ys": "One-Year Starter",
  rp: "Role Player",
  // "Bench" is also a tier name; the outcome says "player" so the two can't be confused.
  bench: "Bench Player",
  bust: "Bust",
  "too early": "Too Early",
};

export interface OutcomeDisplay {
  /** Plain-words outcome, e.g. "One-Year Starter". */
  label: string;
  /** Seasons played so far when the 3-4 year window is still open, from the "(N)" suffix. */
  seasons?: number;
}

export function describeOutcome(finish: string | undefined | null): OutcomeDisplay | undefined {
  if (!finish || !finish.trim()) return undefined;
  const seasonsMatch = finish.match(/\((\d+)\)/);
  const code = finish.replace(/\(\d+\)/, "").trim();
  const label = OUTCOME_NAMES[code.toLowerCase()] ?? code;
  return { label, seasons: seasonsMatch ? Number(seasonsMatch[1]) : undefined };
}

/** One-line form: "One-Year Starter (after 3 seasons)". */
export function outcomeText(finish: string | undefined | null): string | undefined {
  const o = describeOutcome(finish);
  if (!o) return undefined;
  return o.seasons !== undefined ? `${o.label} (after ${o.seasons} season${o.seasons === 1 ? "" : "s"})` : o.label;
}
