import { throwDb } from "./errors";
import type { Db } from "./types";
import type { PaymentInput } from "@/lib/validation/payment";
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
