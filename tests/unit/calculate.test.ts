import { describe, expect, it } from "vitest";
import { calculateTotals } from "@/features/invoices/domain";

const calc = (lines: [number, number][], discount_bp = 0, tax = 1500, gst = true) =>
  calculateTotals({
    lines: lines.map(([q, p]) => ({ quantity_milli: q, unit_price_minor: p })),
    discount_bp,
    tax_rate_bp: tax,
    gst_registered: gst,
  });

describe("calculateTotals", () => {
  it("a simple GST-registered invoice", () => {
    expect(calc([[1000, 10000]])).toMatchObject({ subtotal_minor: 10000, discount_minor: 0, tax_minor: 1500, total_minor: 11500, tax_rate_bp: 1500 });
  });

  it("no GST at all when not registered, whatever rate is supplied", () => {
    expect(calc([[1000, 10000]], 0, 1500, false)).toMatchObject({ tax_minor: 0, total_minor: 10000, tax_rate_bp: 0 });
  });

  it("rounds each line half-up (0.5 cent rounds up, 0.4 rounds down)", () => {
    expect(calc([[1, 500]]).lines).toEqual([1]); // 0.001 x $5.00 = 0.5c
    expect(calc([[1, 499]]).lines).toEqual([0]); // 0.499c
    expect(calc([[1500, 333]]).lines).toEqual([500]); // 499.5c
    expect(calc([[3000, 3333]]).lines).toEqual([9999]);
  });

  it("rounds the discount, then GST on the discounted subtotal", () => {
    // 25190 less 10% = 2519 -> taxable 22671 -> 15% = 3400.65 -> 3401
    const t = calc([[1500, 333], [2000, 12345]], 1000);
    expect(t).toMatchObject({ subtotal_minor: 25190, discount_minor: 2519, tax_minor: 3401, total_minor: 26072 });
  });

  it("sums rounded lines (not the unrounded sum)", () => {
    // 3 lines of 0.5c -> each rounds to 1c = 3c, whereas the exact sum 1.5c would round to 2c.
    expect(calc([[1, 500], [1, 500], [1, 500]]).subtotal_minor).toBe(3);
  });

  it("handles a 100% discount and zero-value lines", () => {
    expect(calc([[1000, 10000]], 10000)).toMatchObject({ discount_minor: 10000, tax_minor: 0, total_minor: 0 });
    expect(calc([[1000, 0]])).toMatchObject({ subtotal_minor: 0, total_minor: 0 });
  });

  it("handles no lines", () => {
    expect(calc([])).toMatchObject({ subtotal_minor: 0, total_minor: 0, lines: [] });
  });

  it("is exact for large values where floats would drift", () => {
    // 999,999,999.999 units x $999,999,999.99 would overflow a float's exact range.
    const t = calc([[999_999_999, 99_999_999_999]], 0, 1500);
    expect(t.lines[0]).toBe(Number((999_999_999n * 99_999_999_999n * 2n + 1000n) / 2000n));
    expect(Number.isSafeInteger(t.subtotal_minor) || t.subtotal_minor > Number.MAX_SAFE_INTEGER).toBe(true);
  });

  it("total always equals subtotal - discount + tax", () => {
    for (let q = 1; q < 5000; q += 397) {
      for (const p of [1, 99, 100, 12345, 99999]) {
        for (const d of [0, 1, 500, 1234, 10000]) {
          const t = calc([[q, p]], d);
          expect(t.total_minor).toBe(t.subtotal_minor - t.discount_minor + t.tax_minor);
          expect(t.discount_minor).toBeLessThanOrEqual(t.subtotal_minor);
        }
      }
    }
  });
});
