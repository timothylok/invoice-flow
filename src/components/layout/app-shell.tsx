import Link from "next/link";
import type { ReactNode } from "react";
import { Plus, ReceiptText } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { BottomNav, SidebarNav } from "./app-nav";

export function Logo() {
  return (
    <span className="flex items-center gap-2 font-semibold tracking-tight">
      <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <ReceiptText className="size-4" aria-hidden />
      </span>
      InvoiceFlow
    </span>
  );
}

/**
 * Authenticated application frame. `account` is rendered in the sidebar footer
 * (desktop) and header (mobile); it is passed in so the shell itself stays
 * static and the session read can stream behind its own Suspense boundary.
 */
export function AppShell({ children, account }: { children: ReactNode; account?: ReactNode }) {
  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r bg-background px-3 py-4 md:flex">
        <Link href="/dashboard" className="px-2 pb-6">
          <Logo />
        </Link>
        <Link href="/invoices/new" className={buttonVariants({ className: "mb-4 w-full" })}>
          <Plus aria-hidden /> Create invoice
        </Link>
        <SidebarNav />
        <div className="mt-auto">{account}</div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-background/95 px-4 backdrop-blur md:hidden">
          <Link href="/dashboard">
            <Logo />
          </Link>
          {account}
        </header>
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-4 pb-28 md:px-8 md:py-8">
          {children}
        </main>
      </div>
      <BottomNav />
    </div>
  );
}
