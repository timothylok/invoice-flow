export type LifecycleStatus = "draft" | "issued" | "cancelled";
export type DeliveryStatus = "not_sent" | "send_requested" | "accepted" | "failed";
export type DisplayStatus = "draft" | "issued" | "sent" | "partially_paid" | "paid" | "overdue" | "cancelled";

/**
 * Payment and overdue state are derived, never stored. Order matters and mirrors the
 * invoice_summaries view: cancelled, draft, paid, overdue, partially_paid, sent, issued.
 * "Sent" means the email provider ACCEPTED it, not that the customer received it.
 * `today` is the NZ calendar date (ISO). An invoice is overdue the day AFTER its due date.
 */
export function deriveDisplayStatus(
  i: {
    lifecycle_status: LifecycleStatus;
    delivery_status: DeliveryStatus;
    total_minor: number;
    amount_paid_minor: number;
    due_date: string;
  },
  today: string,
): DisplayStatus {
  if (i.lifecycle_status === "cancelled") return "cancelled";
  if (i.lifecycle_status === "draft") return "draft";
  if (i.amount_paid_minor >= i.total_minor) return "paid";
  if (i.due_date < today) return "overdue";
  if (i.amount_paid_minor > 0) return "partially_paid";
  if (i.delivery_status === "accepted") return "sent";
  return "issued";
}
