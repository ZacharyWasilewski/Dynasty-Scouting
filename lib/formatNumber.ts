/** Shared display formatters so the same quantity renders the same way everywhere. */

/** A 0–100 score with one decimal; an em dash when there is no usable value. */
export function formatScore(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value) ? value.toFixed(1) : "—";
}

/** A 0–1 or 0–100 percentage rounded to a whole number. Pass `fraction` for 0–1 input. */
export function formatPct(value: number | null | undefined, fraction = false): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return `${Math.round(fraction ? value * 100 : value)}%`;
}

/** An explicitly signed difference, using a true minus sign. */
export function formatSigned(value: number, digits = 3): string {
  return `${value >= 0 ? "+" : "−"}${Math.abs(value).toFixed(digits)}`;
}

/** An overall NFL draft pick, or an em dash when undrafted or unknown. */
export function formatPick(pick: number | null | undefined): string {
  return typeof pick === "number" && Number.isFinite(pick) && pick > 0 ? `#${Math.round(pick)}` : "—";
}
