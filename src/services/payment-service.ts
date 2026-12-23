import { ServiceError, throwDb } from "./errors";
import type { Db } from "./types";
import type { PaymentInput, ReversePaymentInput } from "@/lib/validation/payment";
import type { Tables } from "@/types/database";

export type Payment = Tables<"payments">;

/** Records a payment. The same idempotency key returns the original payment instead of adding another. */
export async function recordPayment(db: Db, invoiceId: string, input: PaymentInput): Promise<Payment> {
  const { data, error } = await db.rpc("record_payment", {
    p_invoice_id: invoiceId,
    p_amount_minor: input.amount_minor,
    p_payment_date: input.payment_date,
    p_payment_method: input.payment_method,
    p_reference: input.reference ?? undefined,
    p_notes: input.notes ?? undefined,
    p_idempotency_key: input.idempotency_key,
  });
  throwDb(error);
  return data;
}

export async function listPayments(db: Db, invoiceId: string): Promise<Payment[]> {
  const { data, error } = await db
    .from("payments")
    .select("*")
    .eq("invoice_id", invoiceId)
    .order("payment_date", { ascending: false })
    .order("created_at", { ascending: false });
  throwDb(error);
  return data ?? [];
}

/**
 * Reverses a payment: the row stays (marked reversed) and the invoice's paid total drops by its amount.
 * Repeating it returns the same reversed payment. The payment must belong to the invoice in the URL.
 */
export async function reversePayment(db: Db, invoiceId: string, paymentId: string, input: ReversePaymentInput): Promise<Payment> {
  const found = await db.from("payments").select("id").eq("id", paymentId).eq("invoice_id", invoiceId).maybeSingle();
  throwDb(found.error);
  if (!found.data) throw new ServiceError("not_found", "Payment not found.");
  const { data, error } = await db.rpc("reverse_payment", { p_payment_id: paymentId, p_reason: input.reason ?? undefined });
  throwDb(error);
  return data;
}
