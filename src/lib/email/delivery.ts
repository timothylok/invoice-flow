export type DeliveryKind = "delivered" | "delayed" | "bounced" | "complained" | "failed" | "suppressed";

// Severity decides the shown state, not arrival order: webhooks can arrive late or out of order, and a late
// "delayed" must never hide "delivered", nor a late "delivered" hide a bounce or complaint. Failed and suppressed
// mean the message never left, so they also outrank delivered.
const RANK: Record<DeliveryKind, number> = { bounced: 6, suppressed: 5, failed: 4, complained: 3, delivered: 2, delayed: 1 };

/** Outcomes the sender should act on (shown as an error). */
export const BAD_DELIVERY: readonly DeliveryKind[] = ["bounced", "complained", "failed", "suppressed"];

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
  failed: "Not sent: the email service could not send it",
  suppressed: "Not sent: the email service blocks this address after an earlier bounce or spam report",
};
