import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { quantityToMilli } from "@/features/invoices/domain";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation/common";
import { ServiceError } from "@/services/errors";
import { getQuote } from "@/services/quote-service";
import { loadEditorData } from "../../../invoices/editor-data";
import { InvoiceEditor } from "../../../invoices/invoice-editor";

export const metadata: Metadata = { title: "Edit quote" };

async function Content({ params }: { params: PageProps<"/quotes/[id]/edit">["params"] }) {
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
  // Finalised quotes are immutable: copy them instead.
  if (detail.quote.status !== "draft") redirect(`/quotes/${id}`);
  const data = await loadEditorData(db, { keepCustomerId: detail.quote.customer_id });
  const q = detail.quote;
  return (
    <InvoiceEditor
      mode="quote"
      invoiceId={id}
      customers={data.customers}
      items={data.items}
      gst={data.gst}
      currency={q.currency}
      today={data.today}
      initial={{
        customer_id: q.customer_id,
        kind: q.kind === "estimate" ? "estimate" : "quote",
        issue_date: q.issue_date,
        due_date: q.expiry_date,
        discount_bp: q.discount_bp,
        notes: q.notes ?? "",
        payment_instructions: "",
        lines: detail.items.map((i) => ({ description: i.description, quantity_milli: quantityToMilli(i.quantity), unit_price_minor: i.unit_price_minor })),
      }}
    />
  );
}

export default function EditQuotePage(props: PageProps<"/quotes/[id]/edit">) {
  return (
    <>
      <PageHeader title="Edit quote" />
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Content params={props.params} />
      </Suspense>
    </>
  );
}
