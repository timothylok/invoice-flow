import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation/common";
import { loadEditorData } from "../../invoices/editor-data";
import { InvoiceEditor } from "../../invoices/invoice-editor";

export const metadata: Metadata = { title: "New quote" };

async function Content({ searchParams }: { searchParams: PageProps<"/quotes/new">["searchParams"] }) {
  await requireUser();
  const sp = await searchParams;
  const data = await loadEditorData(await createClient());
  const wanted = typeof sp.customer === "string" && uuidSchema.safeParse(sp.customer).success ? sp.customer : "";
  return (
    <InvoiceEditor
      mode="quote"
      invoiceId={null}
      customers={data.customers}
      items={data.items}
      gst={data.gst}
      currency={data.business.currency}
      today={data.today}
      initial={{
        customer_id: data.customers.some((c) => c.id === wanted) ? wanted : "",
        kind: sp.kind === "estimate" ? "estimate" : "quote",
        issue_date: data.today,
        due_date: data.defaultExpiry,
        discount_bp: 0,
        notes: "",
        payment_instructions: "",
        lines: [],
      }}
    />
  );
}

export default function NewQuotePage(props: PageProps<"/quotes/new">) {
  return (
    <>
      <PageHeader title="New quote" />
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Content searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
