/** All "today" logic is New Zealand local time. Dates are ISO "YYYY-MM-DD" strings, never Date objects. */
const NZ = "Pacific/Auckland";

export function nzToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: NZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Calendar-day arithmetic, immune to DST (works in UTC on date-only values). */
export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** "2027-01-15" -> "15 January 2027". */
export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en-NZ", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }).format(
    new Date(`${iso}T00:00:00Z`),
  );
}

/** "2027-01-15" -> "15 Jan 2027" for dense lists. */
export function formatDateShort(iso: string): string {
  return new Intl.DateTimeFormat("en-NZ", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }).format(
    new Date(`${iso}T00:00:00Z`),
  );
}
