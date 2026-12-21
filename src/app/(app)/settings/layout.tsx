import Link from "next/link";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { SettingsTabs } from "./settings-tabs";

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <PageHeader title="Settings" />
      <SettingsTabs />
      <div className="max-w-2xl">{children}</div>
      <p className="mt-10 text-xs text-muted-foreground">
        InvoiceFlow doesn&apos;t give tax advice. Check your GST obligations with Inland Revenue or your accountant.{" "}
        <Link href="/dashboard" className="underline">
          Back to dashboard
        </Link>
      </p>
    </>
  );
}
