export type QuoteKind = "quote" | "estimate";
export type QuoteStatus = "draft" | "issued" | "accepted" | "declined";
export type QuoteDisplayStatus = "draft" | "issued" | "sent" | "accepted" | "declined" | "expired" | "converted";

export const QUOTE_KIND_LABELS: Record<QuoteKind, string> = { quote: "Quote", estimate: "Estimate" };

/**
 * Mirrors the quote_summaries view: draft, converted, accepted, declined, expired, sent, issued.
 * `today` is the NZ calendar date (ISO). A quote expires the day AFTER its expiry date.
 */
export function deriveQuoteStatus(
  q: { status: QuoteStatus; delivery_status: string; expiry_date: string; converted_invoice_id: string | null },
  today: string,
): QuoteDisplayStatus {
  if (q.status === "draft") return "draft";
  if (q.converted_invoice_id) return "converted";
  if (q.status === "accepted") return "accepted";
  if (q.status === "declined") return "declined";
  if (q.expiry_date < today) return "expired";
  if (q.delivery_status === "accepted") return "sent";
  return "issued";
}
