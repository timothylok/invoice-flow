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
import { getInvoice } from "@/services/invoice-service";
import { loadEditorData } from "../../editor-data";
import { InvoiceEditor } from "../../invoice-editor";

export const metadata: Metadata = { title: "Edit draft" };

async function Content({ params }: { params: PageProps<"/invoices/[id]/edit">["params"] }) {
  await requireUser();
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();
  const db = await createClient();
  let detail;
  try {
    detail = await getInvoice(db, id);
  } catch (e) {
    if (e instanceof ServiceError && e.code === "not_found") notFound();
    throw e;
  }
  // Issued invoices are immutable: there is nothing to edit.
  if (detail.invoice.lifecycle_status !== "draft") redirect(`/invoices/${id}`);
  const data = await loadEditorData(db, { keepCustomerId: detail.invoice.customer_id });
  const inv = detail.invoice;
  return (
    <InvoiceEditor
      invoiceId={id}
      customers={data.customers}
      items={data.items}
      gst={data.gst}
      currency={inv.currency}
      today={data.today}
      initial={{
        customer_id: inv.customer_id,
        issue_date: inv.issue_date,
        due_date: inv.due_date,
        discount_bp: inv.discount_bp,
        notes: inv.notes ?? "",
        payment_instructions: inv.payment_instructions ?? "",
        lines: detail.items.map((i) => ({ description: i.description, quantity_milli: quantityToMilli(i.quantity), unit_price_minor: i.unit_price_minor })),
      }}
    />
  );
}

export default function EditInvoicePage(props: PageProps<"/invoices/[id]/edit">) {
  return (
    <>
      <PageHeader title="Edit draft" />
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Content params={props.params} />
      </Suspense>
    </>
  );
}
