/**
 * 95% Wilson score interval for a hit rate, returned as percentages (0-100).
 * Used wherever a historical group hit rate is shown so small samples read as
 * ranges, not exact numbers.
 */
export function wilsonInterval(hits: number, total: number, z = 1.96): { low: number; high: number } | null {
  if (!Number.isFinite(hits) || !Number.isFinite(total) || total <= 0) return null;
  const p = Math.min(1, Math.max(0, hits / total));
  const z2 = z * z;
  const denom = 1 + z2 / total;
  const centre = (p + z2 / (2 * total)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p)) / total + z2 / (4 * total * total))) / denom;
  return { low: Math.max(0, (centre - margin) * 100), high: Math.min(100, (centre + margin) * 100) };
}

export function formatInterval(hits: number, total: number): string | null {
  const w = wilsonInterval(hits, total);
  return w ? `${Math.round(w.low)}–${Math.round(w.high)}%` : null;
}
