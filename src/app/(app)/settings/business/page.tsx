import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getBusiness } from "@/services/business-service";
import { BusinessProfileForm, LogoForm } from "../settings-forms";

export const metadata: Metadata = { title: "Business settings" };

async function Content() {
  await requireUser();
  const db = await createClient();
  const business = await getBusiness(db);
  let logoUrl: string | null = null;
  if (business.logo_path) {
    const { data } = await db.storage.from("business-logos").createSignedUrl(business.logo_path, 3600);
    logoUrl = data?.signedUrl ?? null;
  }
  return (
    <div className="space-y-10">
      <section aria-labelledby="logo-h">
        <h2 id="logo-h" className="mb-3 text-base font-semibold">
          Logo
        </h2>
        <LogoForm logoUrl={logoUrl} />
      </section>
      <section aria-labelledby="details-h">
        <h2 id="details-h" className="mb-3 text-base font-semibold">
          Business details
        </h2>
        <BusinessProfileForm business={business} />
      </section>
    </div>
  );
}

export default function BusinessSettingsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Content />
    </Suspense>
  );
}
