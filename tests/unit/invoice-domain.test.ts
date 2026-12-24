import { describe, expect, it } from "vitest";
import { buildInvoiceViewModel, deriveDisplayStatus, needsCustomerIdentifier, formatInvoiceNumber, milliToQuantityString, parseQuantityInput, quantityToMilli } from "@/features/invoices/domain";
import { addDays, formatDate, isIsoDate, nzToday } from "@/lib/dates";

const base = { lifecycle_status: "issued", delivery_status: "not_sent", total_minor: 10000, amount_paid_minor: 0, due_date: "2027-01-15" } as const;

describe("deriveDisplayStatus", () => {
  it("covers every state in precedence order", () => {
    const t = "2027-01-10";
    expect(deriveDisplayStatus({ ...base, lifecycle_status: "draft" }, t)).toBe("draft");
    expect(deriveDisplayStatus({ ...base, lifecycle_status: "cancelled" }, t)).toBe("cancelled");
    expect(deriveDisplayStatus(base, t)).toBe("issued");
    expect(deriveDisplayStatus({ ...base, delivery_status: "send_requested" }, t)).toBe("issued"); // requested is not sent
    expect(deriveDisplayStatus({ ...base, delivery_status: "failed" }, t)).toBe("issued");
    expect(deriveDisplayStatus({ ...base, delivery_status: "accepted" }, t)).toBe("sent");
    expect(deriveDisplayStatus({ ...base, amount_paid_minor: 1 }, t)).toBe("partially_paid");
    expect(deriveDisplayStatus({ ...base, amount_paid_minor: 10000 }, t)).toBe("paid");
  });

  it("is overdue only AFTER the due date, and overdue beats partially paid / sent", () => {
    expect(deriveDisplayStatus(base, "2027-01-15")).toBe("issued");
    expect(deriveDisplayStatus(base, "2027-01-16")).toBe("overdue");
    expect(deriveDisplayStatus({ ...base, amount_paid_minor: 5, delivery_status: "accepted" }, "2027-02-01")).toBe("overdue");
  });

  it("fully paid is never overdue or cancelled-looking", () => {
    expect(deriveDisplayStatus({ ...base, amount_paid_minor: 10000 }, "2030-01-01")).toBe("paid");
  });

  it("a draft or cancelled invoice is never overdue, however late", () => {
    expect(deriveDisplayStatus({ ...base, lifecycle_status: "draft" }, "2030-01-01")).toBe("draft");
    expect(deriveDisplayStatus({ ...base, lifecycle_status: "cancelled" }, "2030-01-01")).toBe("cancelled");
  });
});

describe("formatInvoiceNumber", () => {
  it("pads to six digits and keeps longer numbers intact", () => {
    expect(formatInvoiceNumber("INV-", 1)).toBe("INV-000001");
    expect(formatInvoiceNumber("INV-", 123456)).toBe("INV-123456");
    expect(formatInvoiceNumber("INV-", 1234567)).toBe("INV-1234567");
    expect(formatInvoiceNumber("", 7)).toBe("000007");
  });
});

describe("quantity", () => {
  it.each([["1", 1000], ["1.5", 1500], ["0.25", 250], ["0.001", 1], ["12.345", 12345], [" 2 ", 2000]])("parses %s", (s, n) => {
    expect(parseQuantityInput(s)).toBe(n);
  });
  it.each(["", "0", "0.000", "-1", "1.2345", "abc", "1,5", "1e2", ".5", "9999999999"])("rejects %j", (s) => {
    expect(parseQuantityInput(s)).toBeNull();
  });
  it("round-trips through the display string and DB numerics", () => {
    for (const n of [1, 10, 250, 1000, 1500, 12345, 999_999_999]) {
      expect(parseQuantityInput(milliToQuantityString(n))).toBe(n);
      expect(quantityToMilli(n / 1000)).toBe(n);
    }
  });
});

describe("NZ dates", () => {
  it("nzToday follows New Zealand, not UTC", () => {
    // 11:00 UTC on 31 Dec is already 00:00 on 1 Jan in NZ (NZDT, UTC+13).
    expect(nzToday(new Date("2026-12-31T11:00:00Z"))).toBe("2027-01-01");
    expect(nzToday(new Date("2026-12-31T10:59:59Z"))).toBe("2026-12-31");
    // Winter (NZST, UTC+12).
    expect(nzToday(new Date("2027-06-30T12:00:00Z"))).toBe("2027-07-01");
    expect(nzToday(new Date("2027-06-30T11:59:59Z"))).toBe("2027-06-30");
  });

  it("handles the daylight-saving changeover days", () => {
    // NZDT ends 2027-04-04 03:00 local (a 25-hour day); NZST->NZDT starts 2027-09-26.
    expect(nzToday(new Date("2027-04-03T14:00:00Z"))).toBe("2027-04-04");
    expect(nzToday(new Date("2027-04-04T11:59:00Z"))).toBe("2027-04-04");
    expect(nzToday(new Date("2027-04-04T12:00:00Z"))).toBe("2027-04-05");
  });

  it("addDays is calendar arithmetic across month, year, leap day and DST", () => {
    expect(addDays("2026-12-21", 14)).toBe("2027-01-04");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
    expect(addDays("2027-04-03", 1)).toBe("2027-04-04");
    expect(addDays("2027-04-04", 30)).toBe("2027-05-04");
    expect(addDays("2027-01-15", 0)).toBe("2027-01-15");
  });

  it("validates ISO dates strictly", () => {
    expect(isIsoDate("2027-01-15")).toBe(true);
    for (const bad of ["2027-02-30", "2027-13-01", "27-01-15", "2027/01/15", "", "2027-1-5", "2027-01-15T00:00:00Z"]) {
      expect(isIsoDate(bad), bad).toBe(false);
    }
  });

  it("formats dates in NZ style without timezone drift", () => {
    expect(formatDate("2027-01-15")).toBe("15 January 2027");
    expect(formatDate("2027-04-04")).toBe("4 April 2027");
  });
});

describe("needsCustomerIdentifier ($1,000 threshold)", () => {
  const none = { email: null, phone: "  ", billing_address: "" };
  it("only prompts when the total is strictly over $1,000", () => {
    expect(needsCustomerIdentifier(100_000, none)).toBe(false);
    expect(needsCustomerIdentifier(100_001, none)).toBe(true);
    expect(needsCustomerIdentifier(0, none)).toBe(false);
  });
  it("any one identifier (email, phone or address) satisfies it; blank/whitespace does not", () => {
    expect(needsCustomerIdentifier(500_000, { ...none, email: "a@b.co" })).toBe(false);
    expect(needsCustomerIdentifier(500_000, { ...none, phone: "021 555 0100" })).toBe(false);
    expect(needsCustomerIdentifier(500_000, { ...none, billing_address: "1 Main St" })).toBe(false);
  });
  it("does nothing without a customer chosen", () => {
    expect(needsCustomerIdentifier(500_000, undefined)).toBe(false);
  });
});

describe("buildInvoiceViewModel", () => {
  const base = { invoice_number: "INV000001", lifecycle_status: "issued", currency: "NZD", issue_date: "2027-01-05", due_date: "2027-01-20", discount_bp: 1000, tax_rate_bp: 1500, gst_registered: true, subtotal_minor: 25000, discount_minor: 2500, tax_minor: 3375, total_minor: 25875, amount_paid_minor: 0, notes: " ", payment_instructions: null, business_snapshot: { name: "Biz", gst_number: "123-456-789", bank_account_number: "01-0001-0000001-00" }, customer_snapshot: { name: "Cust" } };
  const items = [{ description: "Work", quantity: 2.5, unit_price_minor: 10000, line_total_minor: 25000 }];

  it("uses the stored totals as-is and labels GST lines", () => {
    const vm = buildInvoiceViewModel(base, items);
    expect(vm.totals.map((t) => [t.key, t.value])).toEqual([["subtotal", "$250.00"], ["discount", "-$25.00"], ["gst", "$33.75"], ["total", "$258.75"]]);
    expect(vm.totals[0].label).toBe("Subtotal (excl. GST)");
    expect(vm.seller.gstNumber).toBe("123-456-789");
    expect(vm.lines[0]).toEqual({ description: "Work", quantity: "2.5", unitPrice: "$100.00", total: "$250.00" });
    expect(vm.amountDue).toBe("$258.75");
    expect(vm.notes).toBeNull(); // blank notes are dropped
    expect(vm.bank?.accountNumber).toBe("01-0001-0000001-00");
  });

  it("shows no GST for a non-registered business, even if a number is on file", () => {
    const vm = buildInvoiceViewModel({ ...base, gst_registered: false, tax_minor: 0, discount_minor: 0, discount_bp: 0, total_minor: 25000 }, items);
    expect(vm.totals.map((t) => t.key)).toEqual(["subtotal", "total"]);
    expect(vm.seller.gstNumber).toBeNull();
  });

  it("subtracts payments from the amount due, and cancelled invoices owe nothing", () => {
    expect(buildInvoiceViewModel({ ...base, amount_paid_minor: 10000 }, items).amountDue).toBe("$158.75");
    const cancelled = buildInvoiceViewModel({ ...base, lifecycle_status: "cancelled" }, items);
    expect(cancelled.cancelled).toBe(true);
    expect(cancelled.amountDue).toBe("$0.00");
  });
});

describe("deriveDisplayStatus with credit notes", () => {
  const t = "2027-01-10";
  it("shows credited, credit owed, and paid on the reduced balance", () => {
    expect(deriveDisplayStatus({ ...base, credited_minor: 10000 }, t)).toBe("credited");
    expect(deriveDisplayStatus({ ...base, credited_minor: 10000 }, "2030-01-01")).toBe("credited"); // never overdue
    expect(deriveDisplayStatus({ ...base, credited_minor: 4000 }, t)).toBe("issued");
    expect(deriveDisplayStatus({ ...base, credited_minor: 4000, amount_paid_minor: 6000 }, t)).toBe("paid");
    expect(deriveDisplayStatus({ ...base, credited_minor: 4000, amount_paid_minor: 3000 }, t)).toBe("partially_paid");
    expect(deriveDisplayStatus({ ...base, credited_minor: 4000, amount_paid_minor: 10000 }, t)).toBe("credit_owed");
    expect(deriveDisplayStatus({ ...base, credited_minor: 4000, amount_paid_minor: 3000 }, "2027-02-01")).toBe("overdue");
    expect(deriveDisplayStatus({ ...base, credited_minor: 10000, amount_paid_minor: 10000 }, t)).toBe("credit_owed");
    expect(deriveDisplayStatus({ ...base, lifecycle_status: "cancelled", credited_minor: 5 }, t)).toBe("cancelled");
  });
});
