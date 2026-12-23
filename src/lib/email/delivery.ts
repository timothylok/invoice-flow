export type DeliveryKind = "delivered" | "delayed" | "bounced" | "complained";

// Severity decides the shown state, not arrival order: webhooks can arrive late or out of order, and a late
// "delayed" must never hide "delivered", nor a late "delivered" hide a bounce or complaint.
const RANK: Record<DeliveryKind, number> = { bounced: 4, complained: 3, delivered: 2, delayed: 1 };

export function deliveryState(kinds: readonly DeliveryKind[]): DeliveryKind | null {
  let best: DeliveryKind | null = null;
  for (const k of kinds) if (best === null || RANK[k] > RANK[best]) best = k;
  return best;
}

export const DELIVERY_LABEL: Record<DeliveryKind, string> = {
  delivered: "Delivered",
  delayed: "Delayed, still trying",
  bounced: "Bounced: the address did not accept it",
  complained: "Marked as spam by the recipient",
};
