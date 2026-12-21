import { z } from "zod";
import { isIsoDate } from "@/lib/dates";
import { optionalText } from "./common";
import { invoiceLineSchema } from "./invoice";

export const QUOTE_KINDS = ["quote", "estimate"] as const;
export const QUOTE_STATUSES = ["draft", "issued", "sent", "accepted", "declined", "expired", "converted"] as const;
export const QUOTE_SORTS = ["newest", "oldest", "expiring", "amount_high", "amount_low", "number"] as const;

const isoDate = (msg: string) => z.string(msg).refine(isIsoDate, msg);

/** Totals and tax are deliberately NOT accepted: the server computes them. */
export const quoteInputSchema = z
  .object({
    customer_id: z.uuid("Choose a customer."),
    kind: z.enum(QUOTE_KINDS, "Choose quote or estimate.").default("quote"),
    issue_date: isoDate("Enter a valid date."),
    expiry_date: isoDate("Enter a valid expiry date."),
    discount_bp: z.number().int().min(0, "Discount cannot be negative.").max(10000, "Discount cannot be over 100%.").default(0),
    notes: optionalText(2000),
    items: z.array(invoiceLineSchema).max(100, "A quote can have up to 100 line items."),
  })
  .refine((v) => v.expiry_date >= v.issue_date, { path: ["expiry_date"], message: "The expiry date can't be before the quote date." });

export type QuoteInput = z.infer<typeof quoteInputSchema>;

export const quoteDecisionSchema = z.object({ decision: z.enum(["accepted", "declined"], "Choose accepted or declined.") });

export const quoteListQuerySchema = z.object({
  q: z.string().max(100).optional(),
  status: z.enum(QUOTE_STATUSES).optional(),
  customer_id: z.uuid().optional(),
  sort: z.enum(QUOTE_SORTS).default("newest"),
});
