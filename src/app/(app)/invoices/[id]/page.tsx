import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Download, FileText, Pencil } from "lucide-react";
import { StatusBadge, type DisplayStatus } from "@/components/invoices/status-badge";
import { PageHeader } from "@/components/layout/page-header";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { buildInvoiceViewModel } from "@/features/invoices/domain";
import { getEmailMode } from "@/lib/email";
import { requireUser } from "@/lib/auth/session";
import { formatDate } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation/common";
import { ServiceError } from "@/services/errors";
import { getInvoice } from "@/services/invoice-service";
import { listPayments } from "@/services/payment-service";
import { listCreditNotes } from "@/services/credit-note-service";
import { sumCredited } from "@/features/credit-notes/domain";
import { milliToQuantityString, quantityToMilli } from "@/features/invoices/domain";
import { listEmailEvents } from "@/services/send-service";
import { nzToday } from "@/lib/dates";
import { cancelInvoiceAction, deleteDraftAction, issueInvoiceAction } from "../actions";
import { CreditNote } from "./credit-note";
import { CreditNotes } from "./credit-notes";
import { EmailHistory } from "./email-history";
import { PaymentHistory } from "./payment-history";
import { RecordPayment } from "./record-payment";
import { SendInvoice } from "./send-invoice";
import { CancelInvoiceButton, DeleteDraftButton, IssueButton } from "../invoice-actions";

export const metadata: Metadata = { title: "Invoice" };

type Snap = Record<string, string | boolean | null> | null;

async function Content({ params, searchParams }: { params: PageProps<"/invoices/[id]">["params"]; searchParams: PageProps<"/invoices/[id]">["searchParams"] }) {
  await requireUser();
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();
  let detail;
  try {
    detail = await getInvoice(await createClient(), id);
  } catch (e) {
    if (e instanceof ServiceError && e.code === "not_found") notFound();
    throw e;
  }
  const { invoice: inv, items } = detail;
  const sp = await searchParams;
  const notice = sp.issued ? "Invoice issued." : sp.saved ? "Draft saved." : sp.cancelled ? "Invoice cancelled." : sp.from_quote ? "Draft invoice created from the accepted quote. Check it, add any variations, then issue it." : null;
  const draft = inv.lifecycle_status === "draft";
  const cust = (inv.customer_snapshot as Snap) ?? null;
  const biz = (inv.business_snapshot as Snap) ?? null;
  const status = inv.display_status as DisplayStatus;
  const vm = buildInvoiceViewModel(inv, items);
  const db = await createClient();
  const events = draft ? [] : await listEmailEvents(db, id);
  const payments = draft ? [] : await listPayments(db, id);
  const creditNotes = draft ? [] : await listCreditNotes(db, id);
  const creditedSoFar = sumCredited(creditNotes);
  const outstanding = inv.total_minor - inv.credited_minor - inv.amount_paid_minor;
  const emailMode = getEmailMode();

  return (
    <>
      <PageHeader
        title={inv.invoice_number ?? "Draft invoice"}
        description={inv.customer_name ?? undefined}
        actions={<StatusBadge status={status} />}
      />
      {notice ? (
        <p role="status" className="mb-6 rounded-lg bg-primary/10 px-3 py-2 text-sm text-primary">
          {notice}
        </p>
      ) : null}

      <div className="grid gap-8 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-6">
          <section aria-label="Details" className="grid gap-4 rounded-2xl border bg-card p-4 text-sm sm:grid-cols-2">
            <div>
              <h2 className="mb-1 font-medium">Bill to</h2>
              <p>{cust?.name ?? inv.customer_name}</p>
              {cust?.company_name ? <p className="text-muted-foreground">{cust.company_name}</p> : null}
              {cust?.email ? <p className="text-muted-foreground">{cust.email}</p> : null}
              {cust?.billing_address ? <p className="whitespace-pre-line text-muted-foreground">{cust.billing_address}</p> : null}
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              <dt className="text-muted-foreground">Issue date</dt>
              <dd>{formatDate(inv.issue_date)}</dd>
              <dt className="text-muted-foreground">Due date</dt>
              <dd>{formatDate(inv.due_date)}</dd>
              {biz?.gst_registered && biz.gst_number ? (
                <>
                  <dt className="text-muted-foreground">GST number</dt>
                  <dd>{String(biz.gst_number)}</dd>
                </>
              ) : null}
            </dl>
          </section>

          <section aria-label="Line items">
            <ul className="divide-y overflow-hidden rounded-2xl border bg-card text-sm">
              {items.length === 0 ? <li className="px-4 py-6 text-center text-muted-foreground">No line items yet.</li> : null}
              {vm.lines.map((l, n) => (
                <li key={items[n].id} className="flex items-start justify-between gap-3 px-4 py-3">
                  <span className="min-w-0 break-words">
                    {l.description}
                    <span className="block text-muted-foreground">
                      {l.quantity} × {l.unitPrice}
                    </span>
                  </span>
                  <span className="shrink-0 font-medium">{l.total}</span>
                </li>
              ))}
            </ul>
          </section>

          {inv.notes ? (
            <section aria-label="Notes" className="text-sm">
              <h2 className="mb-1 font-medium">Notes</h2>
              <p className="whitespace-pre-line text-muted-foreground">{inv.notes}</p>
            </section>
          ) : null}
          {inv.payment_instructions ? (
            <section aria-label="Payment instructions" className="text-sm">
              <h2 className="mb-1 font-medium">Payment instructions</h2>
              <p className="whitespace-pre-line text-muted-foreground">{inv.payment_instructions}</p>
            </section>
          ) : null}
          {!draft ? <CreditNotes notes={creditNotes} currency={inv.currency} /> : null}
          {!draft ? <PaymentHistory payments={payments} currency={inv.currency} invoiceId={id} canReverse={inv.lifecycle_status === "issued"} /> : null}
          {!draft ? <EmailHistory events={events} /> : null}
        </div>

        <aside className="space-y-4">
          <dl className="space-y-1 rounded-2xl border bg-card p-4 text-sm" aria-label="Totals">
            {vm.totals.map((t) => (
              <div key={t.key} className={t.emphasis ? "flex justify-between border-t pt-2 text-base font-semibold" : "flex justify-between"}>
                <dt>{t.label}</dt>
                <dd>{t.value}</dd>
              </div>
            ))}
            {!draft ? (
              <div className="flex justify-between text-muted-foreground">
                <dt>{outstanding < 0 ? "Credit owed to customer" : "Outstanding"}</dt>
                <dd>{vm.amountDue}</dd>
              </div>
            ) : null}
          </dl>

          <div className="space-y-3">
            {draft ? (
              <>
                {items.length > 0 ? <IssueButton action={issueInvoiceAction.bind(null, id)} /> : null}
                <Link href={`/invoices/${id}/edit`} className={buttonVariants({ variant: "outline" })}>
                  <Pencil aria-hidden /> Edit draft
                </Link>
                <DeleteDraftButton action={deleteDraftAction.bind(null, id)} />
              </>
            ) : null}
            {!draft ? (
              <div className="space-y-3">
                {inv.lifecycle_status === "issued" ? (
                  <SendInvoice
                    invoiceId={id}
                    invoiceNumber={inv.invoice_number ?? ""}
                    defaultEmail={vm.buyer.email ?? ""}
                    amountDue={vm.amountDue}
                    mode={emailMode === "disabled" ? "disabled" : "ready"}
                  />
                ) : null}
                {inv.lifecycle_status === "issued" && outstanding > 0 ? (
                  <RecordPayment invoiceId={id} outstandingMinor={outstanding} outstandingLabel={vm.amountDue} today={nzToday()} />
                ) : null}
                {inv.lifecycle_status === "issued" && inv.subtotal_minor > creditedSoFar.subtotal_minor ? (
                  <CreditNote
                    invoiceId={id}
                    invoiceNumber={inv.invoice_number ?? ""}
                    currency={inv.currency}
                    gst={inv.gst_registered}
                    discountBp={inv.discount_bp}
                    taxRateBp={inv.tax_rate_bp}
                    invoiceSubtotalMinor={inv.subtotal_minor}
                    prior={creditedSoFar}
                    lines={items.map((i) => ({ id: i.id, description: i.description, quantity: milliToQuantityString(quantityToMilli(i.quantity)), quantityMilli: quantityToMilli(i.quantity), unitPriceMinor: i.unit_price_minor }))}
                  />
                ) : null}
                <a href={`/api/v1/invoices/${id}/pdf`} target="_blank" rel="noopener" className={buttonVariants({ variant: "outline" })}>
                  <FileText aria-hidden /> View PDF
                </a>
                <a href={`/api/v1/invoices/${id}/pdf?download=1`} className={buttonVariants({ variant: "outline" })}>
                  <Download aria-hidden /> Download PDF
                </a>
              </div>
            ) : null}
            {inv.lifecycle_status === "issued" && inv.amount_paid_minor === 0 && inv.credited_minor === 0 ? <CancelInvoiceButton action={cancelInvoiceAction.bind(null, id)} /> : null}
          </div>
        </aside>
      </div>
    </>
  );
}

export default function InvoicePage(props: PageProps<"/invoices/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Content params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
