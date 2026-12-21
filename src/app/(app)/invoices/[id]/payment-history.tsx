import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { PAYMENT_METHOD_LABELS } from "@/lib/validation/payment";
import type { Payment } from "@/services/payment-service";

export function PaymentHistory({ payments, currency }: { payments: Payment[]; currency: string }) {
  return (
    <section aria-label="Payment history" className="text-sm">
      <h2 className="mb-2 font-medium">Payments</h2>
      {payments.length === 0 ? (
        <p className="text-muted-foreground">No payments recorded.</p>
      ) : (
        <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
          {payments.map((p) => (
            <li key={p.id} className="flex items-start justify-between gap-3 px-4 py-3">
              <span className="min-w-0 break-words">
                {formatDate(p.payment_date)}
                <span className="block text-muted-foreground">
                  {PAYMENT_METHOD_LABELS[p.payment_method as keyof typeof PAYMENT_METHOD_LABELS] ?? p.payment_method}
                  {p.reference ? ` · ${p.reference}` : ""}
                </span>
                {p.notes ? <span className="block text-muted-foreground">{p.notes}</span> : null}
              </span>
              <span className="shrink-0 font-medium">{formatMoney(p.amount_minor, currency)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
