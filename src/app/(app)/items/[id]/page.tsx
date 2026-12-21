import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation/common";
import { getBusiness } from "@/services/business-service";
import { ServiceError } from "@/services/errors";
import { getItem } from "@/services/item-service";
import { ItemForm } from "../item-form";

export const metadata: Metadata = { title: "Edit item" };

async function Content({ params }: { params: PageProps<"/items/[id]">["params"] }) {
  await requireUser();
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();
  const db = await createClient();
  let item;
  try {
    item = await getItem(db, id);
  } catch (e) {
    if (e instanceof ServiceError && e.code === "not_found") notFound();
    throw e;
  }
  const business = await getBusiness(db);
  return (
    <>
      <PageHeader title={item.name} />
      <div className="max-w-2xl">
        <ItemForm item={item} currency={business.currency} />
      </div>
    </>
  );
}

export default function EditItemPage(props: PageProps<"/items/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-80 w-full" />}>
      <Content params={props.params} />
    </Suspense>
  );
}
