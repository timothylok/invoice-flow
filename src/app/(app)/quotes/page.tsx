import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Plus, Search } from "lucide-react";
import { QuoteStatusBadge, quoteStatusLabel } from "@/components/quotes/status-badge";
import { DocSwitch } from "@/components/layout/doc-switch";
import type { QuoteDisplayStatus } from "@/features/quotes/domain";
import { EmptyState, PageHeader } from "@/components/layout/page-header";
import { Pagination } from "@/components/layout/pagination";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth/session";
import { formatDateShort } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { paginationSchema } from "@/lib/validation/common";
import { QUOTE_SORTS, QUOTE_STATUSES, quoteListQuerySchema } from "@/lib/validation/quote";
import { listQuotes } from "@/services/quote-service";

export const metadata: Metadata = { title: "Quotes" };

const PAGE_SIZE = 20;
const SORT_LABELS: Record<(typeof QUOTE_SORTS)[number], string> = {
  newest: "Newest first",
  oldest: "Oldest first",
  expiring: "Expiring soonest",
  amount_high: "Amount: high to low",
  amount_low: "Amount: low to high",
  number: "Quote number",
};
const selectClass = "h-10 w-full rounded-lg border border-input bg-transparent px-2.5 text-base md:text-sm";

async function List({ searchParams }: { searchParams: PageProps<"/quotes">["searchParams"] }) {
  await requireUser();
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const parsed = quoteListQuerySchema.catch({ sort: "newest" } as never).parse({ q: str("q"), status: str("status") || undefined, sort: str("sort") || undefined });
  const { page } = paginationSchema.catch({ page: 1, pageSize: PAGE_SIZE }).parse({ page: sp.page });
  const result = await listQuotes(await createClient(), { q: parsed.q, status: parsed.status, sort: parsed.sort, page, pageSize: PAGE_SIZE });
  const filtered = Boolean(parsed.q || parsed.status);

  return (
    <>
      {sp.deleted ? (
        <p role="status" className="mb-4 rounded-lg bg-primary/10 px-3 py-2 text-sm text-primary">
          Draft deleted.
        </p>
      ) : null}
      <form role="search" className="mb-4 grid gap-2 sm:grid-cols-[1fr_11rem_12rem_auto]">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input type="search" name="q" defaultValue={parsed.q ?? ""} placeholder="Search number or customer" aria-label="Search quotes" className="pl-9" />
        </div>
        <select name="status" defaultValue={parsed.status ?? ""} aria-label="Status" className={selectClass}>
          <option value="">All statuses</option>
          {QUOTE_STATUSES.map((s) => (
            <option key={s} value={s}>
              {quoteStatusLabel(s)}
            </option>
          ))}
        </select>
        <select name="sort" defaultValue={parsed.sort} aria-label="Sort by" className={selectClass}>
          {QUOTE_SORTS.map((s) => (
            <option key={s} value={s}>
              {SORT_LABELS[s]}
            </option>
          ))}
        </select>
        <Button type="submit" variant="outline">
          Apply
        </Button>
      </form>

      {result.rows.length === 0 ? (
        filtered ? (
          <EmptyState
            title="No quotes match"
            action={
              <Link href="/quotes" className={buttonVariants({ variant: "outline" })}>
                Clear filters
              </Link>
            }
          >
            Try a different search or status.
          </EmptyState>
        ) : (
          <EmptyState
            title="No quotes yet"
            action={
              <Link href="/quotes/new" className={buttonVariants()}>
                <Plus aria-hidden /> Create your first quote
              </Link>
            }
          >
            Price a job before you start, then turn the accepted quote into an invoice.
          </EmptyState>
        )
      ) : (
        <>
          <ul className="divide-y overflow-hidden rounded-2xl border bg-card md:hidden" aria-label="Quotes">
            {result.rows.map((i) => (
              <li key={i.id}>
                <Link href={`/quotes/${i.id}`} className="block space-y-1 px-4 py-3 hover:bg-muted/50">
                  <span className="flex items-center justify-between gap-3">
                    <span className="truncate font-medium">{i.quote_number ?? "Draft"}</span>
                    <QuoteStatusBadge status={i.display_status as QuoteDisplayStatus} />
                  </span>
                  <span className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
                    <span className="truncate">{i.customer_name}</span>
                    <span className="shrink-0 font-medium text-foreground">{formatMoney(i.total_minor, i.currency)}</span>
                  </span>
                  <span className="block text-xs text-muted-foreground">{i.kind === "estimate" ? "Estimate" : "Quote"} · valid until {formatDateShort(i.expiry_date)}</span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-hidden rounded-2xl border bg-card md:block">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">Number</th>
                  <th scope="col" className="px-4 py-2 font-medium">Customer</th>
                  <th scope="col" className="px-4 py-2 font-medium">Type</th>
                  <th scope="col" className="px-4 py-2 font-medium">Valid until</th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">Total</th>
                  <th scope="col" className="px-4 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {result.rows.map((i) => (
                  <tr key={i.id} className="hover:bg-muted/50">
                    <td className="px-4 py-3">
                      <Link href={`/quotes/${i.id}`} className="font-medium text-primary hover:underline">
                        {i.quote_number ?? "Draft"}
                      </Link>
                    </td>
                    <td className="max-w-56 truncate px-4 py-3">{i.customer_name}</td>
                    <td className="px-4 py-3">{i.kind === "estimate" ? "Estimate" : "Quote"}</td>
                    <td className="px-4 py-3">{formatDateShort(i.expiry_date)}</td>
                    <td className="px-4 py-3 text-right font-medium">{formatMoney(i.total_minor, i.currency)}</td>
                    <td className="px-4 py-3">
                      <QuoteStatusBadge status={i.display_status as QuoteDisplayStatus} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={result.total} basePath="/quotes" params={{ q: parsed.q, status: parsed.status, sort: parsed.sort === "newest" ? undefined : parsed.sort }} />
    </>
  );
}

export default function QuotesPage(props: PageProps<"/quotes">) {
  return (
    <>
      <PageHeader
        title="Quotes"
        actions={
          <Link href="/quotes/new" className={buttonVariants()}>
            <Plus aria-hidden /> New quote
          </Link>
        }
      />
      <DocSwitch active="quotes" />
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <List searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
