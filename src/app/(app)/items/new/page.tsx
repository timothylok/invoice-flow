import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getBusiness } from "@/services/business-service";
import { ItemForm } from "../item-form";

export const metadata: Metadata = { title: "Add item" };

async function Content() {
  await requireUser();
  const business = await getBusiness(await createClient());
  return <ItemForm currency={business.currency} />;
}

export default function NewItemPage() {
  return (
    <>
      <PageHeader title="Add item" />
      <div className="max-w-2xl">
        <Suspense fallback={<Skeleton className="h-80 w-full" />}>
          <Content />
        </Suspense>
      </div>
    </>
  );
}
