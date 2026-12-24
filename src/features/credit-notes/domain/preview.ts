/**
 * PREVIEW ONLY: what a credit would come to, shown before the user confirms. The database (issue_credit_note) is the
 * source of truth; integration tests check this matches it. Same cumulative rounding: discount and GST are worked out
 * on everything credited so far on the invoice, minus what earlier credit notes took.
 */
export type CreditPreviewInvoice = { discount_bp: number; tax_rate_bp: number; subtotal_minor: number };
export type CreditedSoFar = { subtotal_minor: number; discount_minor: number; tax_minor: number };

const roundHalfUp = (x: number) => Math.floor(x + 0.5);

export function previewCredit(inv: CreditPreviewInvoice, prior: CreditedSoFar, subtotalMinor: number) {
  const cumSub = prior.subtotal_minor + subtotalMinor;
  const cumDisc = roundHalfUp((cumSub * inv.discount_bp) / 10000);
  const cumTax = roundHalfUp(((cumSub - cumDisc) * inv.tax_rate_bp) / 10000);
  const discount = cumDisc - prior.discount_minor;
  const tax = cumTax - prior.tax_minor;
  return { subtotal_minor: subtotalMinor, discount_minor: discount, tax_minor: tax, total_minor: subtotalMinor - discount + tax, exceeds: cumSub > inv.subtotal_minor };
}

export function sumCredited(notes: CreditedSoFar[]): CreditedSoFar {
  return notes.reduce(
    (a, n) => ({ subtotal_minor: a.subtotal_minor + n.subtotal_minor, discount_minor: a.discount_minor + n.discount_minor, tax_minor: a.tax_minor + n.tax_minor }),
    { subtotal_minor: 0, discount_minor: 0, tax_minor: 0 },
  );
}
