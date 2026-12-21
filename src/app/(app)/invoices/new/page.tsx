import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation/common";
import { loadEditorData } from "../editor-data";
import { InvoiceEditor } from "../invoice-editor";

export const metadata: Metadata = { title: "New invoice" };

async function Content({ searchParams }: { searchParams: PageProps<"/invoices/new">["searchParams"] }) {
  await requireUser();
  const sp = await searchParams;
  const data = await loadEditorData(await createClient());
  const wanted = typeof sp.customer === "string" && uuidSchema.safeParse(sp.customer).success ? sp.customer : "";
  return (
    <InvoiceEditor
      invoiceId={null}
      customers={data.customers}
      items={data.items}
      gst={data.gst}
      currency={data.business.currency}
      today={data.today}
      initial={{
        customer_id: data.customers.some((c) => c.id === wanted) ? wanted : "",
        issue_date: data.today,
        due_date: data.defaultDue,
        discount_bp: 0,
        notes: "",
        payment_instructions: "",
        lines: [],
      }}
    />
  );
}

export default function NewInvoicePage(props: PageProps<"/invoices/new">) {
  return (
    <>
      <PageHeader title="New invoice" />
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Content searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
