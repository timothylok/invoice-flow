/**
 * Invoice maths. Integer minor units, BigInt internally, half-up rounding at each step:
 *   line      = round(quantity x unit price)
 *   discount  = round(subtotal x discount%)
 *   GST       = round((subtotal - discount) x rate%)   -- only if GST registered
 *   total     = subtotal - discount + GST
 * This MUST match recalc_draft_totals in supabase/migrations (tests/integration/calculation-parity).
 */
export type LineInput = { quantity_milli: number; unit_price_minor: number };

export type Totals = {
  lines: number[];
  subtotal_minor: number;
  discount_minor: number;
  tax_minor: number;
  total_minor: number;
  /** The rate actually applied (0 when not GST registered). */
  tax_rate_bp: number;
};

/** Round-half-up of num/den for non-negative integers. */
function divRound(num: bigint, den: bigint): bigint {
  return (num * 2n + den) / (2n * den);
}

export function calculateTotals(input: {
  lines: LineInput[];
  discount_bp: number;
  tax_rate_bp: number;
  gst_registered: boolean;
}): Totals {
  const lines = input.lines.map((l) => divRound(BigInt(l.quantity_milli) * BigInt(l.unit_price_minor), 1000n));
  const subtotal = lines.reduce((a, b) => a + b, 0n);
  const discount = divRound(subtotal * BigInt(input.discount_bp), 10000n);
  const rate = input.gst_registered ? input.tax_rate_bp : 0;
  const tax = divRound((subtotal - discount) * BigInt(rate), 10000n);
  const total = subtotal - discount + tax;
  return {
    lines: lines.map(Number),
    subtotal_minor: Number(subtotal),
    discount_minor: Number(discount),
    tax_minor: Number(tax),
    total_minor: Number(total),
    tax_rate_bp: rate,
  };
}
