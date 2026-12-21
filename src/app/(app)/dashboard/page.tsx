import type { Metadata } from "next";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Dashboard" };

async function Welcome() {
  await requireUser();
  const supabase = await createClient();
  const { data: business } = await supabase.from("businesses").select("name").maybeSingle();
  return <h1 className="text-2xl font-semibold tracking-tight">Welcome, {business?.name ?? "there"}</h1>;
}

export default function DashboardPage() {
  return (
    <Suspense>
      <Welcome />
    </Suspense>
  );
}
