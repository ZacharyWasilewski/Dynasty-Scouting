/**
 * The sheet wraps every score in MIN(100, ...), so a handful of the very best
 * players tie at exactly 100 on Raw, Pre-Draft, O.I.S. and Prospect Score even
 * though their true totals are higher. These helpers rebuild the true totals
 * from the same weight columns the sheet's formulas use.
 *
 *   Raw        = SUM(first 4 weight columns) [+ RB production grade] / divisor
 *   Pre-Draft  = SUM(first 4 weight columns) + Mock weight [+ RB production grade] / divisor
 *   O.I.S.     = SUM(first 5 weight columns) / divisor
 *   Prospect   = SUM(all weight columns)
 *
 * The divisors are not stored anywhere readable, so each one is fitted from the
 * rows that are NOT capped on the same tab, and only trusted if it reproduces
 * those rows. Anything that does not validate is left as the sheet's own value.
 */

export type Pos = "QB" | "RB" | "WR" | "TE";
type Row = string[];

export interface CapitalTable {
  lower: (number | null)[]; // index 0 is UDFA
  higher: (number | null)[];
  weights: (number | null)[];
  factor: number;
}
export interface ProdGradeTable {
  grades: string[];
  weights: (number | null)[];
  factor: number;
}
export interface ScaleTables {
  capital?: CapitalTable;
  prodGrade?: ProdGradeTable;
}

const toNum = (s: string | undefined): number | null => {
  if (s === undefined) return null;
  const t = s.trim().replace(/,/g, "");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

const LABEL_COL = 2; // C
const FIRST_VALUE_COL = 3; // D
const FACTOR_COL = 13; // N
const MAX_TIERS = 9;

/** Reads the draft-capital (ADP) band table and, for RB, the production-grade
 *  table out of each position's section of the Weight Scales tab. */
export function parseScaleTables(rows: Row[]): Record<Pos, ScaleTables> {
  const out: Record<Pos, ScaleTables> = { QB: {}, RB: {}, WR: {}, TE: {} };
  const starts: { pos: Pos; row: number }[] = [];
  for (let r = 0; r < rows.length; r++) {
    for (const cell of rows[r] ?? []) {
      const t = cell?.trim().toUpperCase() ?? "";
      if (!t) continue;
      for (const pos of ["QB", "RB", "WR", "TE"] as const) {
        if ((t === pos || t === `${pos}S` || t.startsWith(`${pos}S `)) && !starts.some((x) => x.row === r)) {
          starts.push({ pos, row: r });
        }
      }
    }
  }
  starts.sort((a, b) => a.row - b.row);
  const label = (r: number) => rows[r]?.[LABEL_COL]?.trim() ?? "";
  const slice = (r: number) => (rows[r] ?? []).slice(FIRST_VALUE_COL, FIRST_VALUE_COL + MAX_TIERS);

  starts.forEach((s, idx) => {
    const end = starts[idx + 1]?.row ?? rows.length;
    for (let r = s.row; r < end - 1; r++) {
      const head = label(r).toUpperCase();
      if (head === "ADP" && label(r + 1) === "Lower Index" && !out[s.pos].capital) {
        const factor = toNum(rows[r + 3]?.[FACTOR_COL]);
        if (factor === null) continue;
        out[s.pos].capital = {
          lower: slice(r + 1).map(toNum),
          higher: slice(r + 2).map(toNum),
          weights: slice(r + 3).map(toNum),
          factor,
        };
      }
      if (s.pos === "RB" && head === "PROD" && label(r + 1) === "Index" && !out.RB.prodGrade) {
        const factor = toNum(rows[r + 2]?.[FACTOR_COL]);
        if (factor === null) continue;
        out.RB.prodGrade = {
          grades: slice(r + 1).map((x) => (x ?? "").trim().toUpperCase()),
          weights: slice(r + 2).map(toNum),
          factor,
        };
      }
    }
  });
  return out;
}

/** The weight a mock-draft pick earns: the same band table the ADP weight uses. */
export function mockWeight(table: CapitalTable | undefined, mock: number | "UDFA"): number | undefined {
  if (!table) return undefined;
  if (mock === "UDFA") {
    const w = table.weights[0];
    return w === null || w === undefined ? undefined : w * table.factor;
  }
  for (let i = 1; i < table.weights.length; i++) {
    const lo = table.lower[i];
    const hi = table.higher[i];
    const w = table.weights[i];
    if (lo === null || lo === undefined || hi === null || hi === undefined || w === null || w === undefined) continue;
    if (mock >= hi && mock <= lo) return w * table.factor;
  }
  return undefined;
}

export function prodGradeWeight(table: ProdGradeTable | undefined, grade: string | undefined): number | undefined {
  if (!table || !grade) return undefined;
  const i = table.grades.indexOf(grade.trim().toUpperCase());
  const w = i >= 0 ? table.weights[i] : null;
  return w === null || w === undefined ? undefined : w * table.factor;
}

export interface UncappedRowInput {
  weights: number[]; // the tab's weight columns, in sheet order
  mockWeight?: number;
  prodWeight?: number; // RB production-grade term
  raw?: number; // the sheet's own (capped) values
  preDraft?: number;
  ois?: number;
  prospect?: number;
}
export interface UncappedRowResult {
  raw?: number;
  preDraft?: number;
  ois?: number;
  prospect?: number;
}

const CAP = 99.995;
const MAX_PLAUSIBLE = 130;
const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);
const round2 = (v: number) => Math.round(v * 100) / 100;
const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

type Kind = "raw" | "preDraft" | "ois";
const numerator = (pos: Pos, kind: Kind, r: UncappedRowInput): number | undefined => {
  if (r.weights.length < 5) return undefined;
  if (kind === "ois") return sum(r.weights.slice(0, 5));
  let n = sum(r.weights.slice(0, 4));
  if (kind === "preDraft") {
    if (r.mockWeight === undefined) return undefined;
    n += r.mockWeight;
  }
  if (pos === "RB") {
    if (r.prodWeight === undefined) return undefined;
    n += r.prodWeight;
  }
  return n;
};

/** Per row, the uncapped value of every score the sheet capped at 100 (others stay undefined). */
export function computeUncappedScores(pos: Pos, rows: UncappedRowInput[]): UncappedRowResult[] {
  const results: UncappedRowResult[] = rows.map(() => ({}));

  for (const kind of ["raw", "preDraft", "ois"] as const) {
    const pairs: { i: number; n: number; v: number }[] = [];
    rows.forEach((r, i) => {
      const v = r[kind];
      const n = numerator(pos, kind, r);
      if (v !== undefined && n !== undefined && n > 0) pairs.push({ i, n, v });
    });
    const calib = pairs.filter((p) => p.v < CAP && p.v > 5);
    if (calib.length < 5) continue;
    const divisor = round2(median(calib.map((p) => p.n / p.v)));
    if (!(divisor > 0)) continue;
    const good = calib.filter((p) => Math.abs(round2(p.n / divisor) - p.v) <= 0.06).length;
    if (good / calib.length < 0.95) continue;
    for (const p of pairs) {
      if (p.v < CAP) continue;
      const u = round2(p.n / divisor);
      if (u > 100 && u <= MAX_PLAUSIBLE) results[p.i]![kind] = u;
    }
  }

  // Prospect Score is the plain sum of every weight column.
  rows.forEach((r, i) => {
    if (r.prospect === undefined || r.prospect < CAP || r.weights.length < 6) return;
    const s = sum(r.weights);
    if (s > 100 && s <= MAX_PLAUSIBLE) results[i]!.prospect = s;
  });
  return results;
}
