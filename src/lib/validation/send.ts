import { z } from "zod";
import { optionalText } from "./common";

export const sendInvoiceSchema = z.object({
  recipient_email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.").max(254)),
  message: optionalText(1000),
  /** Chosen by the client when the send dialog opens; the same key never sends twice. */
  idempotency_key: z.string().trim().min(8, "Missing send key.").max(128),
});
export type SendInvoiceInput = z.infer<typeof sendInvoiceSchema>;
