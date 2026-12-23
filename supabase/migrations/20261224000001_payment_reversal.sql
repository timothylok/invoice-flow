-- Reverse a wrongly recorded payment without deleting it.
-- The row stays for the audit trail, marked reversed; the invoice's paid total drops by its amount, so the
-- status (paid / partially paid / overdue) is derived as before and an invoice with no live payments can be cancelled.
-- Invariant: invoices.amount_paid_minor = sum(amount_minor) of that invoice's payments where reversed_at is null.
-- Reversing is idempotent: the state is the key, so a repeat returns the already-reversed payment unchanged.

alter table public.payments
  add column reversed_at timestamptz,
  add column reversal_reason text check (reversal_reason is null or char_length(reversal_reason) <= 500),
  add constraint payments_reason_needs_reversal check (reversal_reason is null or reversed_at is not null);

create function public.reverse_payment(p_payment_id uuid, p_reason text default null)
returns public.payments
language plpgsql security definer set search_path = '' as $$
declare
  inv_id uuid;
  inv public.invoices;
  pay public.payments;
begin
  select invoice_id into inv_id from public.payments where id = p_payment_id;
  if not found then raise exception 'payment_not_found'; end if;

  -- Lock the invoice first (same order as record_payment), then re-read the payment under the lock.
  select * into inv from public.invoices where id = inv_id for update;
  if not found or not public.is_business_owner(inv.business_id) then
    raise exception 'payment_not_found';
  end if;
  select * into pay from public.payments where id = p_payment_id;

  if pay.reversed_at is not null then return pay; end if;
  if inv.lifecycle_status <> 'issued' then raise exception 'invoice_not_issued'; end if;

  update public.payments
     set reversed_at = now(), reversal_reason = nullif(btrim(p_reason), '')
   where id = pay.id
  returning * into pay;

  update public.invoices set amount_paid_minor = amount_paid_minor - pay.amount_minor where id = inv.id;
  return pay;
end $$;

revoke all on function public.reverse_payment(uuid, text) from public, anon;
grant execute on function public.reverse_payment(uuid, text) to authenticated;

-- A reversed payment counts as never received.
create or replace function public.dashboard_metrics(p_from date default null, p_to date default null)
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
      where reversed_at is null and (p_from is null or payment_date >= p_from) and (p_to is null or payment_date <= p_to)),
    (select coalesce(sum(total_minor - amount_paid_minor), 0)::bigint from public.invoices
      where lifecycle_status = 'issued' and total_minor > amount_paid_minor),
    (select count(*) from public.invoices
      where lifecycle_status = 'issued' and total_minor > amount_paid_minor),
    (select coalesce(sum(outstanding_minor), 0)::bigint from public.invoice_summaries where display_status = 'overdue'),
    (select count(*) from public.invoice_summaries where display_status = 'overdue');
$$;
