import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Plus, UserPlus } from "lucide-react";
import { StatusBadge, type DisplayStatus } from "@/components/invoices/status-badge";
import { PageHeader } from "@/components/layout/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PERIOD_OPTIONS, PERIODS, parsePeriod, resolvePeriod } from "@/features/dashboard/period";
import { requireUser } from "@/lib/auth/session";
import { formatDateShort, nzToday } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { getDashboardMetrics } from "@/services/dashboard-service";
import { listInvoices } from "@/services/invoice-service";

export const metadata: Metadata = { title: "Dashboard" };

const selectClass = "h-10 w-full rounded-lg border border-input bg-transparent px-2.5 text-base md:text-sm";

function Metric({ label, value, note, href, tone }: { label: string; value: string; note: string; href?: string; tone?: "danger" }) {
  const body = (
    <>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className={`mt-1 text-xl font-semibold tracking-tight sm:text-2xl ${tone === "danger" ? "text-destructive" : ""}`} data-testid={`metric-${label.toLowerCase()}`}>
        {value}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">{note}</p>
    </>
  );
  const cls = "block min-w-0 rounded-2xl border bg-card p-4";
  return href ? (
    <Link href={href} className={`${cls} hover:bg-muted/50`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

async function Content({ searchParams }: { searchParams: PageProps<"/dashboard">["searchParams"] }) {
  await requireUser();
  const sp = await searchParams;
  const today = nzToday();
  const period = resolvePeriod(parsePeriod(typeof sp.period === "string" ? sp.period : undefined), today);
  const db = await createClient();
  const [{ data: business }, m, recent] = await Promise.all([
    db.from("businesses").select("name,currency").maybeSingle(),
    getDashboardMetrics(db, period),
    listInvoices(db, { sort: "newest", page: 1, pageSize: 5 }),
  ]);
  const currency = business?.currency ?? "NZD";
  const money = (n: number) => formatMoney(n, currency);
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

  return (
    <>
      <PageHeader
        title={`Welcome, ${business?.name ?? "there"}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/quotes/new" className={buttonVariants({ variant: "outline" })}>
              <Plus aria-hidden /> New quote
            </Link>
            <Link href="/invoices/new" className={buttonVariants()}>
              <Plus aria-hidden /> New invoice
            </Link>
          </div>
        }
      />

      <form method="get" className="mb-4 flex items-end gap-2">
        <div className="min-w-0 flex-1 space-y-1.5 sm:max-w-xs">
          <label htmlFor="period" className="text-sm font-medium">
            Period
          </label>
          <select id="period" name="period" defaultValue={period.period} className={selectClass}>
            {PERIODS.map((p) => (
              <option key={p} value={p}>
                {PERIOD_OPTIONS[p]}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" variant="outline">
          Update
        </Button>
      </form>
      <p className="mb-4 text-sm text-muted-foreground" data-testid="period-label">
        {period.label}
      </p>

      <section aria-label="Key figures" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metric label="Invoiced" value={money(m.invoiced_minor)} note={`${plural(m.invoiced_count, "invoice")} in this period`} />
        <Metric label="Received" value={money(m.received_minor)} note="Payments in this period" />
        <Metric label="Outstanding" value={money(m.outstanding_minor)} note={`${plural(m.outstanding_count, "invoice")}, as of today`} />
        <Metric label="Overdue" value={money(m.overdue_minor)} note={`${plural(m.overdue_count, "invoice")}, as of today`} href={m.overdue_count > 0 ? "/invoices?status=overdue" : undefined} tone={m.overdue_minor > 0 ? "danger" : undefined} />
      </section>

      <section aria-label="Recent invoices" className="mt-8">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-medium">Recent invoices</h2>
          {recent.total > 0 ? (
            <Link href="/invoices" className="text-sm text-primary underline-offset-4 hover:underline">
              View all
            </Link>
          ) : null}
        </div>
        {recent.rows.length === 0 ? (
          <div className="rounded-2xl border border-dashed bg-card px-6 py-10 text-center text-sm text-muted-foreground">
            <p>No invoices yet.</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Link href="/invoices/new" className={buttonVariants()}>
                <Plus aria-hidden /> Create your first invoice
              </Link>
              <Link href="/customers/new" className={buttonVariants({ variant: "outline" })}>
                <UserPlus aria-hidden /> Add a customer
              </Link>
            </div>
          </div>
        ) : (
          <ul className="divide-y overflow-hidden rounded-2xl border bg-card text-sm">
            {recent.rows.map((i) => (
              <li key={i.id}>
                <Link href={`/invoices/${i.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted/50">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{i.invoice_number ?? "Draft"}</span>
                    <span className="block truncate text-muted-foreground">
                      {i.customer_name} · {formatDateShort(i.issue_date)}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <span className="font-medium">{money(i.total_minor)}</span>
                    <StatusBadge status={i.display_status as DisplayStatus} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

export default function DashboardPage(props: PageProps<"/dashboard">) {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <Content searchParams={props.searchParams} />
    </Suspense>
  );
}
