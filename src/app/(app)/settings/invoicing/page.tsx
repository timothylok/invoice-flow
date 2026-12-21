import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getBusiness } from "@/services/business-service";
import { InvoicingSettingsForm } from "../settings-forms";

export const metadata: Metadata = { title: "Invoicing settings" };

async function Content() {
  await requireUser();
  const business = await getBusiness(await createClient());
  return <InvoicingSettingsForm business={business} />;
}

export default function InvoicingSettingsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Content />
    </Suspense>
  );
}
