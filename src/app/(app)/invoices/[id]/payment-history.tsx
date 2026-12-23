import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { PAYMENT_METHOD_LABELS } from "@/lib/validation/payment";
import type { Payment } from "@/services/payment-service";
import { ReversePayment } from "./reverse-payment";

const when = (iso: string) => new Intl.DateTimeFormat("en-NZ", { timeZone: "Pacific/Auckland", dateStyle: "medium" }).format(new Date(iso));

export function PaymentHistory({ payments, currency, invoiceId, canReverse }: { payments: Payment[]; currency: string; invoiceId: string; canReverse: boolean }) {
  return (
    <section aria-label="Payment history" className="text-sm">
      <h2 className="mb-2 font-medium">Payments</h2>
      {payments.length === 0 ? (
        <p className="text-muted-foreground">No payments recorded.</p>
      ) : (
        <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
          {payments.map((p) => {
            const reversed = p.reversed_at !== null;
            return (
              <li key={p.id} className="flex items-start justify-between gap-3 px-4 py-3">
                <span className="min-w-0 break-words">
                  <span className={reversed ? "line-through" : undefined}>{formatDate(p.payment_date)}</span>
                  <span className="block text-muted-foreground">
                    {PAYMENT_METHOD_LABELS[p.payment_method as keyof typeof PAYMENT_METHOD_LABELS] ?? p.payment_method}
                    {p.reference ? ` · ${p.reference}` : ""}
                  </span>
                  {p.notes ? <span className="block text-muted-foreground">{p.notes}</span> : null}
                  {reversed ? (
                    <span className="block text-destructive">
                      Reversed {when(p.reversed_at!)}
                      {p.reversal_reason ? `: ${p.reversal_reason}` : ""}
                    </span>
                  ) : null}
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <span className={reversed ? "font-medium text-muted-foreground line-through" : "font-medium"}>{formatMoney(p.amount_minor, currency)}</span>
                  {canReverse && !reversed ? <ReversePayment invoiceId={invoiceId} paymentId={p.id} amountLabel={formatMoney(p.amount_minor, currency)} /> : null}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
