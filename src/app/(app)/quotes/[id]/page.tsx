import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Check, Copy, Download, FileText, Pencil, ReceiptText, Send, Trash2, X } from "lucide-react";
import { QuoteStatusBadge } from "@/components/quotes/status-badge";
import { PageHeader } from "@/components/layout/page-header";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { buildQuoteViewModel, type QuoteDisplayStatus } from "@/features/quotes/domain";
import { getEmailMode } from "@/lib/email";
import { requireUser } from "@/lib/auth/session";
import { formatDate } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation/common";
import { ServiceError } from "@/services/errors";
import { getQuote } from "@/services/quote-service";
import { listQuoteEmailEvents } from "@/services/send-service";
import { EmailHistory } from "../../invoices/[id]/email-history";
import { SendInvoice } from "../../invoices/[id]/send-invoice";
import {
  acceptQuoteAction,
  convertQuoteAction,
  declineQuoteAction,
  deleteDraftQuoteAction,
  duplicateQuoteAction,
  issueQuoteAction,
  sendQuoteAction,
} from "../actions";
import { QuoteActionButton } from "../quote-actions";

export const metadata: Metadata = { title: "Quote" };

type Snap = Record<string, string | boolean | null> | null;

const NOTICES: Record<string, string> = {
  issued: "Quote finalised. Send it or download the PDF.",
  saved: "Draft saved.",
  accepted: "Marked as accepted. You can now create the invoice.",
  declined: "Marked as declined.",
};

async function Content({ params, searchParams }: { params: PageProps<"/quotes/[id]">["params"]; searchParams: PageProps<"/quotes/[id]">["searchParams"] }) {
  await requireUser();
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();
  const db = await createClient();
  let detail;
  try {
    detail = await getQuote(db, id);
  } catch (e) {
    if (e instanceof ServiceError && e.code === "not_found") notFound();
    throw e;
  }
  const { quote: q, items } = detail;
  const sp = await searchParams;
  const notice = Object.keys(NOTICES).find((k) => sp[k]);
  const draft = q.status === "draft";
  const status = q.display_status as QuoteDisplayStatus;
  const label = q.kind === "estimate" ? "estimate" : "quote";
  const Label = label === "estimate" ? "Estimate" : "Quote";
  const cust = (q.customer_snapshot as Snap) ?? null;
  const vm = buildQuoteViewModel(q, items);
  const events = draft ? [] : await listQuoteEmailEvents(db, id);
  const total = vm.totals.find((t) => t.key === "total")?.value ?? "";
  const open = status === "issued" || status === "sent";
  const emailMode = getEmailMode();

  return (
    <>
      <PageHeader title={q.quote_number ?? `Draft ${label}`} description={`${Label} · ${q.customer_name ?? ""}`} actions={<QuoteStatusBadge status={status} />} />
      {notice ? (
        <p role="status" className="mb-6 rounded-lg bg-primary/10 px-3 py-2 text-sm text-primary">
          {NOTICES[notice].replace("Quote", Label)}
        </p>
      ) : null}
      {status === "expired" ? (
        <p role="note" className="mb-6 rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-900">
          This {label} expired on {formatDate(q.expiry_date)}. Copy it to a new {label} with fresh dates if the client still wants the work.
        </p>
      ) : null}

      <div className="grid gap-8 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-6">
          <section aria-label="Details" className="grid gap-4 rounded-2xl border bg-card p-4 text-sm sm:grid-cols-2">
            <div>
              <h2 className="mb-1 font-medium">Prepared for</h2>
              <p>{cust?.name ?? q.customer_name}</p>
              {cust?.company_name ? <p className="text-muted-foreground">{cust.company_name}</p> : null}
              {cust?.email ? <p className="text-muted-foreground">{cust.email}</p> : null}
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              <dt className="text-muted-foreground">{Label} date</dt>
              <dd>{formatDate(q.issue_date)}</dd>
              <dt className="text-muted-foreground">Valid until</dt>
              <dd>{formatDate(q.expiry_date)}</dd>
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

          {q.notes ? (
            <section aria-label="Notes" className="text-sm">
              <h2 className="mb-1 font-medium">Notes</h2>
              <p className="whitespace-pre-line text-muted-foreground">{q.notes}</p>
            </section>
          ) : null}
          {vm.terms ? <p className="text-sm text-muted-foreground">{vm.terms}</p> : null}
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
          </dl>

          <div className="space-y-3">
            {draft ? (
              <>
                {items.length > 0 ? (
                  <QuoteActionButton action={issueQuoteAction.bind(null, id)}>
                    <Send aria-hidden /> Finalise {label}
                  </QuoteActionButton>
                ) : null}
                <Link href={`/quotes/${id}/edit`} className={buttonVariants({ variant: "outline", className: "w-full" })}>
                  <Pencil aria-hidden /> Edit draft
                </Link>
                <QuoteActionButton
                  action={deleteDraftQuoteAction.bind(null, id)}
                  variant="outline"
                  confirm={{ warning: "This permanently deletes the draft. It has no number yet.", label: "Yes, delete draft" }}
                >
                  <Trash2 aria-hidden /> Delete draft
                </QuoteActionButton>
              </>
            ) : null}

            {status === "accepted" ? (
              <QuoteActionButton action={convertQuoteAction.bind(null, id)}>
                <ReceiptText aria-hidden /> Create invoice
              </QuoteActionButton>
            ) : null}
            {status === "converted" && q.converted_invoice_id ? (
              <Link href={`/invoices/${q.converted_invoice_id}`} className={buttonVariants({ className: "w-full" })}>
                <ReceiptText aria-hidden /> View invoice
              </Link>
            ) : null}

            {open ? (
              <SendInvoice
                invoiceId={id}
                invoiceNumber={q.quote_number ?? ""}
                defaultEmail={vm.buyer.email ?? ""}
                amountDue={total}
                summary={`${total} total`}
                docLabel={label}
                sendAction={sendQuoteAction}
                mode={emailMode === "disabled" ? "disabled" : "ready"}
              />
            ) : null}
            {open ? (
              <div className="grid grid-cols-2 gap-2">
                <QuoteActionButton action={acceptQuoteAction.bind(null, id)} variant="outline">
                  <Check aria-hidden /> Accepted
                </QuoteActionButton>
                <QuoteActionButton
                  action={declineQuoteAction.bind(null, id)}
                  variant="outline"
                  confirm={{ warning: `Mark this ${label} as declined? You can't accept it afterwards.`, label: "Yes, declined" }}
                >
                  <X aria-hidden /> Declined
                </QuoteActionButton>
              </div>
            ) : null}
            {status === "expired" ? (
              <QuoteActionButton
                action={declineQuoteAction.bind(null, id)}
                variant="outline"
                confirm={{ warning: `Mark this ${label} as declined?`, label: "Yes, declined" }}
              >
                <X aria-hidden /> Mark declined
              </QuoteActionButton>
            ) : null}

            {!draft ? (
              <>
                <a href={`/api/v1/quotes/${id}/pdf`} target="_blank" rel="noopener" className={buttonVariants({ variant: "outline", className: "w-full" })}>
                  <FileText aria-hidden /> View PDF
                </a>
                <a href={`/api/v1/quotes/${id}/pdf?download=1`} className={buttonVariants({ variant: "outline", className: "w-full" })}>
                  <Download aria-hidden /> Download PDF
                </a>
                <QuoteActionButton action={duplicateQuoteAction.bind(null, id)} variant="outline">
                  <Copy aria-hidden /> Copy to new {label}
                </QuoteActionButton>
              </>
            ) : null}
          </div>
        </aside>
      </div>
    </>
  );
}

export default function QuotePage(props: PageProps<"/quotes/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Content params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
