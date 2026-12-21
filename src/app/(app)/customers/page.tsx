import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Plus, Search } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/layout/page-header";
import { Pagination } from "@/components/layout/pagination";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { paginationSchema } from "@/lib/validation/common";
import { listCustomers } from "@/services/customer-service";

export const metadata: Metadata = { title: "Customers" };

const PAGE_SIZE = 20;

async function List({ searchParams }: { searchParams: PageProps<"/customers">["searchParams"] }) {
  await requireUser();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const archived = sp.archived === "1";
  const { page } = paginationSchema.catch({ page: 1, pageSize: PAGE_SIZE }).parse({ page: sp.page });
  const result = await listCustomers(await createClient(), { q, includeArchived: archived, page, pageSize: PAGE_SIZE });

  return (
    <>
      <form role="search" className="mb-4 flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input type="search" name="q" defaultValue={q} placeholder="Search customers" aria-label="Search customers" className="pl-9" />
        </div>
        {archived ? <input type="hidden" name="archived" value="1" /> : null}
        <Button type="submit" variant="outline">
          Search
        </Button>
      </form>
      <div className="mb-4 text-sm">
        <Link
          href={archived ? `/customers${q ? `?q=${encodeURIComponent(q)}` : ""}` : `/customers?archived=1${q ? `&q=${encodeURIComponent(q)}` : ""}`}
          className="text-primary hover:underline"
        >
          {archived ? "Hide archived customers" : "Show archived customers"}
        </Link>
      </div>

      {result.rows.length === 0 ? (
        q ? (
          <EmptyState title="No customers match your search">Try a different name, company or email.</EmptyState>
        ) : (
          <EmptyState
            title="No customers yet"
            action={
              <Link href="/customers/new" className={buttonVariants()}>
                <Plus aria-hidden /> Add your first customer
              </Link>
            }
          >
            Add a customer to start invoicing them.
          </EmptyState>
        )
      ) : (
        <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
          {result.rows.map((c) => (
            <li key={c.id}>
              <Link href={`/customers/${c.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted/50">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{c.name}</span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {[c.company_name, c.email].filter(Boolean).join(" · ") || "No contact details"}
                  </span>
                </span>
                {c.archived_at ? <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">Archived</span> : null}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={result.total} basePath="/customers" params={{ q: q || undefined, archived: archived ? "1" : undefined }} />
    </>
  );
}

export default function CustomersPage(props: PageProps<"/customers">) {
  return (
    <>
      <PageHeader
        title="Customers"
        actions={
          <Link href="/customers/new" className={buttonVariants()}>
            <Plus aria-hidden /> Add customer
          </Link>
        }
      />
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <List searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
