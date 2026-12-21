-- Dashboard figures, computed in the database so sums are exact (bigint) and never paginated.
-- SECURITY INVOKER: row level security applies, so a caller only ever sums their own business.
--  * invoiced   = total of issued (not cancelled, not draft) invoices, by issue date, within the period
--  * received   = payments, by payment date, within the period
--  * outstanding / overdue = CURRENT balances as of today (Pacific/Auckland), independent of the period
-- A null bound means "no limit" on that side.
create function public.dashboard_metrics(p_from date default null, p_to date default null)
returns table (
  invoiced_minor bigint, invoiced_count bigint,
  received_minor bigint,
  outstanding_minor bigint, outstanding_count bigint,
  overdue_minor bigint, overdue_count bigint
)
language sql stable security invoker set search_path = '' as $$
  select
    (select coalesce(sum(total_minor), 0)::bigint from public.invoices
      where lifecycle_status = 'issued' and (p_from is null or issue_date >= p_from) and (p_to is null or issue_date <= p_to)),
    (select count(*) from public.invoices
      where lifecycle_status = 'issued' and (p_from is null or issue_date >= p_from) and (p_to is null or issue_date <= p_to)),
    (select coalesce(sum(amount_minor), 0)::bigint from public.payments
      where (p_from is null or payment_date >= p_from) and (p_to is null or payment_date <= p_to)),
    (select coalesce(sum(total_minor - amount_paid_minor), 0)::bigint from public.invoices
      where lifecycle_status = 'issued' and total_minor > amount_paid_minor),
    (select count(*) from public.invoices
      where lifecycle_status = 'issued' and total_minor > amount_paid_minor),
    (select coalesce(sum(outstanding_minor), 0)::bigint from public.invoice_summaries where display_status = 'overdue'),
    (select count(*) from public.invoice_summaries where display_status = 'overdue');
$$;

revoke all on function public.dashboard_metrics(date, date) from public, anon;
grant execute on function public.dashboard_metrics(date, date) to authenticated;
