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
import { formatMoney } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { paginationSchema } from "@/lib/validation/common";
import { getBusiness } from "@/services/business-service";
import { listItems } from "@/services/item-service";

export const metadata: Metadata = { title: "Items" };

const PAGE_SIZE = 20;

async function List({ searchParams }: { searchParams: PageProps<"/items">["searchParams"] }) {
  await requireUser();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const inactive = sp.inactive === "1";
  const { page } = paginationSchema.catch({ page: 1, pageSize: PAGE_SIZE }).parse({ page: sp.page });
  const db = await createClient();
  const [result, business] = await Promise.all([
    listItems(db, { q, includeInactive: inactive, page, pageSize: PAGE_SIZE }),
    getBusiness(db),
  ]);

  return (
    <>
      {sp.added === "1" ? (
        <p role="status" className="mb-4 rounded-lg bg-primary/10 px-3 py-2 text-sm text-primary">
          Item added.
        </p>
      ) : null}
      <form role="search" className="mb-4 flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input type="search" name="q" defaultValue={q} placeholder="Search items" aria-label="Search items" className="pl-9" />
        </div>
        {inactive ? <input type="hidden" name="inactive" value="1" /> : null}
        <Button type="submit" variant="outline">
          Search
        </Button>
      </form>
      <div className="mb-4 text-sm">
        <Link
          href={inactive ? `/items${q ? `?q=${encodeURIComponent(q)}` : ""}` : `/items?inactive=1${q ? `&q=${encodeURIComponent(q)}` : ""}`}
          className="text-primary hover:underline"
        >
          {inactive ? "Hide inactive items" : "Show inactive items"}
        </Link>
      </div>
      {result.rows.length === 0 ? (
        q ? (
          <EmptyState title="No items match your search">Try a different name.</EmptyState>
        ) : (
          <EmptyState
            title="No saved items yet"
            action={
              <Link href="/items/new" className={buttonVariants()}>
                <Plus aria-hidden /> Add an item
              </Link>
            }
          >
            Save the services and products you bill often, then add them to invoices in one tap.
          </EmptyState>
        )
      ) : (
        <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
          {result.rows.map((it) => (
            <li key={it.id}>
              <Link href={`/items/${it.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted/50">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{it.name}</span>
                  {it.description ? <span className="block truncate text-sm text-muted-foreground">{it.description}</span> : null}
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-medium tabular-nums">{formatMoney(it.unit_price_minor, business.currency)}</span>
                  <span className="block text-xs text-muted-foreground">
                    per {it.unit_type}
                    {it.active ? "" : " · inactive"}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={result.total} basePath="/items" params={{ q: q || undefined, inactive: inactive ? "1" : undefined }} />
    </>
  );
}

export default function ItemsPage(props: PageProps<"/items">) {
  return (
    <>
      <PageHeader
        title="Items"
        description="Services and products you bill often."
        actions={
          <Link href="/items/new" className={buttonVariants()}>
            <Plus aria-hidden /> Add item
          </Link>
        }
      />
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <List searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
