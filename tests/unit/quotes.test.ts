import { describe, expect, it } from "vitest";
import { buildQuoteViewModel, deriveQuoteStatus } from "@/features/quotes/domain";
import { renderQuoteEmail } from "@/lib/email/template";
import { quoteInputSchema } from "@/lib/validation/quote";

const base = { status: "issued" as const, delivery_status: "not_sent", expiry_date: "2027-01-20", converted_invoice_id: null };

describe("deriveQuoteStatus", () => {
  it("follows the view's precedence", () => {
    expect(deriveQuoteStatus({ ...base, status: "draft", expiry_date: "2000-01-01" }, "2027-01-10")).toBe("draft");
    expect(deriveQuoteStatus({ ...base, status: "accepted", converted_invoice_id: "x" }, "2099-01-01")).toBe("converted");
    expect(deriveQuoteStatus({ ...base, status: "accepted" }, "2099-01-01")).toBe("accepted");
    expect(deriveQuoteStatus({ ...base, status: "declined" }, "2027-01-10")).toBe("declined");
    expect(deriveQuoteStatus({ ...base, delivery_status: "accepted" }, "2027-01-10")).toBe("sent");
    expect(deriveQuoteStatus(base, "2027-01-10")).toBe("issued");
  });
  it("expires the day after the expiry date, even if sent", () => {
    expect(deriveQuoteStatus(base, "2027-01-20")).toBe("issued");
    expect(deriveQuoteStatus({ ...base, delivery_status: "accepted" }, "2027-01-21")).toBe("expired");
  });
});

const row = {
  quote_number: "QU-000003",
  kind: "quote",
  currency: "NZD",
  issue_date: "2027-01-06",
  expiry_date: "2027-01-20",
  discount_bp: 0,
  tax_rate_bp: 1500,
  gst_registered: true,
  subtotal_minor: 100000,
  discount_minor: 0,
  tax_minor: 15000,
  total_minor: 115000,
  notes: "Excludes plastering",
  business_snapshot: { name: "Whangārei <b>Plumbing</b>", email: "o@x.test", gst_number: "123-456-789", gst_registered: true, bank_account_number: "12-3456-7890123-00" },
  customer_snapshot: { name: "Tāne <script>" },
};
const items = [{ description: "Labour", quantity: 1, unit_price_minor: 100000, line_total_minor: 100000 }];

describe("buildQuoteViewModel", () => {
  it("labels a quote and drops payment details", () => {
    const vm = buildQuoteViewModel(row, items);
    expect(vm).toMatchObject({ title: "Quote", issueLabel: "Quote date", dueLabel: "Valid until", partyLabel: "Prepared for", amountDueLabel: null, bank: null, paymentInstructions: null, number: "QU-000003" });
    expect(vm.terms).toContain("fixed price");
    expect(vm.terms).toContain("20 January 2027");
    expect(vm.totals.find((t) => t.key === "total")?.value).toBe("$1,150.00");
    expect(vm.totals.some((t) => t.key === "paid")).toBe(false);
  });
  it("says an estimate is not a fixed price", () => {
    const vm = buildQuoteViewModel({ ...row, kind: "estimate" }, items);
    expect(vm.title).toBe("Estimate");
    expect(vm.issueLabel).toBe("Estimate date");
    expect(vm.terms).toContain("not a fixed price");
  });
});

describe("renderQuoteEmail", () => {
  it("escapes HTML, keeps a one-line subject, and has no bank details", () => {
    const vm = buildQuoteViewModel({ ...row, kind: "estimate" }, items);
    const e = renderQuoteEmail(vm, "See <img src=x onerror=alert(1)>");
    expect(e.subject).toBe("Estimate QU-000003 from Whangārei b Plumbing /b");
    expect(e.html).not.toContain("<script>");
    expect(e.html).not.toContain("<img");
    expect(e.text).toContain("Total: $1,150.00");
    expect(e.text).toContain("Valid until: 20 January 2027");
    expect(e.text + e.html).not.toContain("12-3456");
  });
});

describe("quoteInputSchema", () => {
  const ok = { customer_id: "00000000-0000-4000-8000-000000000000", issue_date: "2027-01-06", expiry_date: "2027-01-20", items: [] };
  it("defaults kind to quote and rejects expiry before the quote date", () => {
    expect(quoteInputSchema.parse(ok).kind).toBe("quote");
    expect(quoteInputSchema.safeParse({ ...ok, expiry_date: "2027-01-05" }).success).toBe(false);
    expect(quoteInputSchema.safeParse({ ...ok, kind: "guess" }).success).toBe(false);
  });
  it("never accepts client totals", () => {
    expect(quoteInputSchema.parse({ ...ok, total_minor: 1 } as never)).not.toHaveProperty("total_minor");
  });
});
