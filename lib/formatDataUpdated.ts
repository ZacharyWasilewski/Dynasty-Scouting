/**
 * One format for every "data updated" stamp on the site (Analytics,
 * Classes and the footer), always in Eastern time so the server render
 * and the browser agree: "Dec 16, 2026, 4:47 AM ET".
 */
export function formatDataUpdated(value: Date | string): string {
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "";
  const date = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric" }).format(d);
  const time = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }).format(d);
  return `${date}, ${time} ET`;
}
