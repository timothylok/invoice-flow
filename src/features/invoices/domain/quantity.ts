/** Quantities have up to 3 decimals and are handled as integer thousandths ("milli-units"). */
export const MAX_QUANTITY_MILLI = 999_999_999;

/** "1.5" -> 1500. Null for zero, negatives, >3 decimals or junk. */
export function parseQuantityInput(input: string): number | null {
  const m = /^(\d+)(?:\.(\d{1,3}))?$/.exec(input.trim());
  if (!m) return null;
  const milli = Number(m[1]) * 1000 + Number((m[2] ?? "").padEnd(3, "0") || "0");
  return milli > 0 && milli <= MAX_QUANTITY_MILLI ? milli : null;
}

/** DB/JSON numeric (e.g. 1.5) -> thousandths. Safe because stored values have at most 3 decimals. */
export function quantityToMilli(q: number): number {
  return Math.round(q * 1000);
}

/** 1500 -> "1.5", 2000 -> "2", 250 -> "0.25" (for inputs and display). */
export function milliToQuantityString(milli: number): string {
  const whole = Math.floor(milli / 1000);
  const frac = String(milli % 1000).padStart(3, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : String(whole);
}
