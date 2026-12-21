/**
 * Money helpers. Amounts are integer minor units (cents) held in `number`s that are
 * always safe integers (see MAX_MINOR). Never use floats for arithmetic; calculations
 * live in src/features/invoices/domain and use BigInt.
 *
 * This module is pure (no Next.js / Supabase imports) so it can move to a shared
 * package when the mobile app arrives.
 */

/** NZ$999,999,999.99: far below Number.MAX_SAFE_INTEGER cents, plenty for an invoice. */
export const MAX_MINOR = 99_999_999_999;

/**
 * Parses what a person types into a money field ("1,234.50", "$150", "0.5") into minor
 * units. Returns null for anything ambiguous: negatives, letters, >2 decimals, empty.
 */
export function parseMoneyInput(input: string): number | null {
  const cleaned = input.trim().replace(/^[A-Za-z]{0,3}\s*\$?\s*/, "").replace(/,/g, "");
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!m) return null;
  const whole = Number(m[1]);
  if (!Number.isSafeInteger(whole)) return null;
  const minor = whole * 100 + Number((m[2] ?? "").padEnd(2, "0") || "0");
  return minor <= MAX_MINOR ? minor : null;
}

/** 15000 -> "150.00" (for pre-filling inputs; no currency symbol or grouping). */
export function minorToInput(minor: number): string {
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(minor);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/** 123456 -> "$1,234.56". Formats from a decimal string, so no float rounding is involved. */
export function formatMoney(minor: number, currency = "NZD", locale = "en-NZ"): string {
  const nf = new Intl.NumberFormat(locale, { style: "currency", currency });
  return nf.format(minorToInput(minor) as unknown as number);
}
