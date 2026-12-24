import { z } from "zod";
import { isIsoDate } from "@/lib/dates";
import { MAX_MINOR } from "@/lib/money";
import { optionalText, requiredText } from "./common";

export const INVOICE_STATUSES = ["draft", "issued", "sent", "partially_paid", "paid", "overdue", "credit_owed", "credited", "cancelled"] as const;
export const INVOICE_SORTS = ["newest", "oldest", "due_soon", "amount_high", "amount_low", "number"] as const;

const isoDate = (msg: string) => z.string(msg).refine(isIsoDate, msg);

export const invoiceLineSchema = z.object({
  description: requiredText(1000, "Describe this line."),
  quantity: z
    .number("Enter a quantity like 1 or 2.5.")
    .min(0.001, "Quantity must be more than zero.")
    .max(999_999.999, "That quantity is too large.")
    .refine((q) => Math.abs(q * 1000 - Math.round(q * 1000)) < 1e-6, "Use up to 3 decimal places."),
  unit_price_minor: z
    .number("Enter a price like 150 or 150.00.")
    .int("Enter a price like 150 or 150.00.")
    .min(0, "The price cannot be negative.")
    .max(MAX_MINOR, "That price is too large."),
});

/** Totals and tax are deliberately NOT accepted: the server computes them. */
export const invoiceInputSchema = z
  .object({
    customer_id: z.uuid("Choose a customer."),
    issue_date: isoDate("Enter a valid issue date."),
    due_date: isoDate("Enter a valid due date."),
    discount_bp: z.number().int().min(0, "Discount cannot be negative.").max(10000, "Discount cannot be over 100%.").default(0),
    notes: optionalText(2000),
    payment_instructions: optionalText(2000),
    items: z.array(invoiceLineSchema).max(100, "An invoice can have up to 100 line items."),
  })
  .refine((v) => v.due_date >= v.issue_date, { path: ["due_date"], message: "The due date can't be before the issue date." });

export type InvoiceInput = z.infer<typeof invoiceInputSchema>;
export type InvoiceLineInput = z.infer<typeof invoiceLineSchema>;

export const invoiceListQuerySchema = z.object({
  q: z.string().max(100).optional(),
  status: z.enum(INVOICE_STATUSES).optional(),
  customer_id: z.uuid().optional(),
  sort: z.enum(INVOICE_SORTS).default("newest"),
});
