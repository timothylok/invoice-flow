export type LifecycleStatus = "draft" | "issued" | "cancelled";
export type DeliveryStatus = "not_sent" | "send_requested" | "accepted" | "failed";
export type DisplayStatus = "draft" | "issued" | "sent" | "partially_paid" | "paid" | "overdue" | "cancelled" | "credited" | "credit_owed";

/**
 * Payment and overdue state are derived, never stored. Order matters and mirrors the
 * invoice_summaries view: cancelled, draft, credit_owed, credited, paid, overdue, partially_paid, sent, issued.
 * Credit notes reduce what is owed: the balance is total - credited - paid; below zero is credit owed to the customer.
 * "Sent" means the email provider ACCEPTED it, not that the customer received it.
 * `today` is the NZ calendar date (ISO). An invoice is overdue the day AFTER its due date.
 */
export function deriveDisplayStatus(
  i: {
    lifecycle_status: LifecycleStatus;
    delivery_status: DeliveryStatus;
    total_minor: number;
    amount_paid_minor: number;
    credited_minor?: number;
    due_date: string;
  },
  today: string,
): DisplayStatus {
  if (i.lifecycle_status === "cancelled") return "cancelled";
  if (i.lifecycle_status === "draft") return "draft";
  const owed = i.total_minor - (i.credited_minor ?? 0);
  if (i.amount_paid_minor > owed) return "credit_owed";
  if ((i.credited_minor ?? 0) >= i.total_minor) return "credited";
  if (i.amount_paid_minor >= owed) return "paid";
  if (i.due_date < today) return "overdue";
  if (i.amount_paid_minor > 0) return "partially_paid";
  if (i.delivery_status === "accepted") return "sent";
  return "issued";
}
