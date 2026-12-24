import { z } from "zod";
import { MAX_MINOR } from "@/lib/money";

const lineByItem = z.object({
  invoice_item_id: z.uuid("Choose a valid invoice line."),
  quantity: z.number().positive("Enter a quantity greater than zero.").max(999_999.999),
});
const lumpSum = z.object({
  description: z.string().trim().min(1, "Describe the credit.").max(1000),
  unit_price_minor: z.number().int("Enter an amount in cents.").min(1, "Enter an amount greater than zero.").max(MAX_MINOR),
});

export const creditNoteInputSchema = z
  .object({
    /** What changed. Printed on the credit note. */
    reason: z.string().trim().min(1, "Describe what changed.").max(500, "Use 500 characters or fewer."),
    /** Credit everything still left on the invoice (ignores `items`). */
    credit_all: z.boolean().optional(),
    items: z.array(z.union([lineByItem, lumpSum])).max(100).optional(),
    /** Chosen by the client when the form opens; the same key never issues twice. */
    idempotency_key: z.string().trim().min(8, "Missing request key.").max(128),
  })
  .refine((v) => v.credit_all === true || (v.items?.length ?? 0) > 0, { message: "Choose at least one line or amount to credit.", path: ["items"] });
export type CreditNoteInput = z.infer<typeof creditNoteInputSchema>;
