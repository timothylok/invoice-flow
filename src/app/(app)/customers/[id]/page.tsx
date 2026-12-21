import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { StatusBadge, type DisplayStatus } from "@/components/invoices/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth/session";
import { formatMoney } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation/common";
import { getCustomer } from "@/services/customer-service";
import { ServiceError } from "@/services/errors";
import { toggleArchiveCustomer } from "../actions";
import { CustomerForm } from "../customer-form";

export const metadata: Metadata = { title: "Customer" };

async function Content({ params, searchParams }: { params: PageProps<"/customers/[id]">["params"]; searchParams: PageProps<"/customers/[id]">["searchParams"] }) {
  await requireUser();
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();
  const db = await createClient();
  let customer;
  try {
    customer = await getCustomer(db, id);
  } catch (e) {
    if (e instanceof ServiceError && e.code === "not_found") notFound();
    throw e;
  }
  const created = (await searchParams).created === "1";
  const { data: invoices } = await db
    .from("invoice_summaries")
    .select("id, invoice_number, issue_date, total_minor, currency, display_status")
    .eq("customer_id", id)
    .order("issue_date", { ascending: false })
    .limit(50);
  const archive = toggleArchiveCustomer.bind(null, id, !customer.archived_at);

  return (
    <>
      <PageHeader
        title={customer.name}
        description={customer.archived_at ? "This customer is archived." : undefined}
        actions={
          <Link href={`/invoices/new?customer=${id}`} className={buttonVariants()}>
            <Plus aria-hidden /> New invoice
          </Link>
        }
      />
      {created ? (
        <p role="status" className="mb-6 rounded-lg bg-primary/10 px-3 py-2 text-sm text-primary">
          Customer added.
        </p>
      ) : null}
      <div className="grid gap-10 lg:grid-cols-2">
        <section aria-labelledby="details-h" className="max-w-2xl">
          <h2 id="details-h" className="mb-3 text-base font-semibold">
            Details
          </h2>
          <CustomerForm customer={customer} />
          <form action={archive} className="mt-6">
            <Button type="submit" variant="outline">
              {customer.archived_at ? "Restore customer" : "Archive customer"}
            </Button>
            <p className="mt-2 text-sm text-muted-foreground">
              Archived customers are hidden from new invoices. Their existing invoices are kept.
            </p>
          </form>
        </section>
        <section aria-labelledby="history-h">
          <h2 id="history-h" className="mb-3 text-base font-semibold">
            Invoice history
          </h2>
          {invoices && invoices.length > 0 ? (
            <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
              {invoices.map((inv) => (
                <li key={inv.id}>
                  <Link href={`/invoices/${inv.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted/50">
                    <span className="min-w-0">
                      <span className="block font-medium">{inv.invoice_number ?? "Draft"}</span>
                      <span className="block text-sm text-muted-foreground">{inv.issue_date}</span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <span className="font-medium tabular-nums">{formatMoney(inv.total_minor ?? 0, inv.currency ?? "NZD")}</span>
                      <StatusBadge status={inv.display_status as DisplayStatus} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-2xl border border-dashed bg-card px-4 py-8 text-center text-sm text-muted-foreground">
              No invoices for this customer yet.
            </p>
          )}
        </section>
      </div>
    </>
  );
}

export default function CustomerPage(props: PageProps<"/customers/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Content params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
