import { z } from "zod";
import { MAX_MINOR } from "@/lib/money";
import { isIsoDate } from "@/lib/dates";
import { optionalText } from "./common";

export const PAYMENT_METHODS = ["bank_transfer", "cash", "card", "other"] as const;
export const PAYMENT_METHOD_LABELS: Record<(typeof PAYMENT_METHODS)[number], string> = {
  bank_transfer: "Bank transfer",
  cash: "Cash",
  card: "Card",
  other: "Other",
};

export const paymentInputSchema = z.object({
  amount_minor: z.number().int("Enter an amount in cents.").min(1, "Enter an amount greater than zero.").max(MAX_MINOR, "That amount is too large."),
  payment_date: z.string().refine(isIsoDate, "Enter a valid date."),
  payment_method: z.enum(PAYMENT_METHODS, "Choose a payment method."),
  reference: optionalText(100),
  notes: optionalText(500),
  /** Chosen by the client per payment attempt; the same key never records twice. */
  idempotency_key: z.string().trim().min(8, "Missing payment key.").max(128),
});
export type PaymentInput = z.infer<typeof paymentInputSchema>;

export const reversePaymentSchema = z.object({ reason: optionalText(500) });
export type ReversePaymentInput = z.infer<typeof reversePaymentSchema>;
