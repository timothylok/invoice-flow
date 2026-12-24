-- Credit notes (NZ "supply correction information"): reduce what is owed on an issued invoice.
--
-- Decisions (Tim, 2026-12-24):
--  * A credit note credits any amount, by invoice line (quantity) or as a lump-sum line, up to the invoice subtotal.
--  * Own gap-free sequence per business (CN-000001), allocated under the business row lock like invoices and quotes.
--  * Issued in one step, never a draft: a numbered credit note is never edited or deleted.
--  * Uses the INVOICE's discount and GST rate (not current business settings), and the invoice's frozen snapshots.
--  * Cumulative rounding: discount and GST are computed on everything credited so far on that invoice, minus what
--    earlier credit notes took. So credits always add up to the invoice to the cent, and a full credit closes it.
--  * Reason ("description of the change") is required.
--  * The invoice keeps credited_minor. Outstanding = total - credited - paid; below zero means credit owed to the
--    customer (the refund itself is recorded outside the app). Payments are capped at total - credited - paid.
--  * Dashboard "invoiced" drops by credit notes in the period of the credit note date.
--  * An invoice with credits can't be cancelled (the credit note is the correction).

alter table public.businesses
  add column credit_note_prefix text not null default 'CN-' check (char_length(credit_note_prefix) <= 10),
  add column next_credit_note_number integer not null default 1 check (next_credit_note_number >= 1);

alter table public.invoices
  add column credited_minor bigint not null default 0 check (credited_minor >= 0),
  add constraint invoices_credited_within_total check (credited_minor <= total_minor);

create table public.credit_notes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  credit_note_number text not null,
  invoice_number text not null,
  credit_date date not null default public.nz_today(),
  reason text not null check (char_length(reason) between 1 and 500),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  discount_bp integer not null check (discount_bp between 0 and 10000),
  tax_rate_bp integer not null check (tax_rate_bp between 0 and 10000),
  gst_registered boolean not null,
  subtotal_minor bigint not null check (subtotal_minor > 0),
  discount_minor bigint not null check (discount_minor >= 0),
  tax_minor bigint not null check (tax_minor >= 0),
  total_minor bigint not null check (total_minor >= 0),
  business_snapshot jsonb not null,
  customer_snapshot jsonb not null,
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 128),
  created_at timestamptz not null default now(),
  constraint credit_notes_total_consistent check (total_minor = subtotal_minor - discount_minor + tax_minor),
  constraint credit_notes_unique_number unique (business_id, credit_note_number),
  -- A double-click or a retry after a dropped response returns the first credit note.
  constraint credit_notes_idempotent unique (invoice_id, idempotency_key)
);
create index credit_notes_invoice_idx on public.credit_notes (invoice_id, created_at);
create index credit_notes_business_date_idx on public.credit_notes (business_id, credit_date);

create table public.credit_note_items (
  id uuid primary key default gen_random_uuid(),
  credit_note_id uuid not null references public.credit_notes (id) on delete cascade,
  -- Null for a lump-sum line.
  invoice_item_id uuid references public.invoice_items (id) on delete set null,
  description text not null check (char_length(description) between 1 and 1000),
  quantity numeric(12, 3) not null check (quantity > 0),
  unit_price_minor bigint not null check (unit_price_minor >= 0),
  line_total_minor bigint not null check (line_total_minor >= 0),
  sort_order integer not null default 0
);
create index credit_note_items_note_idx on public.credit_note_items (credit_note_id, sort_order);

alter table public.credit_notes enable row level security;
alter table public.credit_note_items enable row level security;
create policy credit_notes_select on public.credit_notes for select to authenticated
  using (public.is_business_owner(business_id));
create policy credit_note_items_select on public.credit_note_items for select to authenticated
  using (exists (select 1 from public.credit_notes cn where cn.id = credit_note_id and public.is_business_owner(cn.business_id)));

-- Read-only for users: only issue_credit_note writes these.
revoke all on public.credit_notes, public.credit_note_items from anon, authenticated;
grant select on public.credit_notes, public.credit_note_items to authenticated;

-- ---------------------------------------------------------------------------
-- Issue a credit note.
-- p_items: [{ "invoice_item_id": uuid, "quantity": n }  -- credit part or all of an invoice line
--          | { "description": text, "unit_price_minor": n }]  -- lump sum, quantity 1, GST-exclusive
-- p_credit_all: credit whatever is left (ignores p_items). With no earlier credits it copies the invoice lines.
-- ---------------------------------------------------------------------------
create function public.issue_credit_note(
  p_invoice_id uuid,
  p_reason text,
  p_idempotency_key text,
  p_items jsonb default '[]'::jsonb,
  p_credit_all boolean default false
) returns public.credit_notes
language plpgsql security definer set search_path = '' as $$
declare
  inv public.invoices;
  biz public.businesses;
  cn public.credit_notes;
  it public.invoice_items;
  elem jsonb;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_prior_sub bigint; v_prior_disc bigint; v_prior_tax bigint;
  v_sub bigint := 0; v_cum_sub bigint; v_cum_disc bigint; v_cum_tax bigint;
  v_disc bigint; v_tax bigint;
  v_qty numeric; v_price bigint; v_desc text; v_line bigint; v_item uuid;
  v_lines jsonb := '[]'::jsonb;
  v_number text;
  v_order integer := 0;
begin
  -- Lock order: invoice, then business (same as issue_invoice).
  select * into inv from public.invoices where id = p_invoice_id for update;
  if not found or not public.is_business_owner(inv.business_id) then raise exception 'invoice_not_found'; end if;

  if p_idempotency_key is null or char_length(p_idempotency_key) not between 8 and 128 then
    raise exception 'idempotency_key_invalid';
  end if;
  select * into cn from public.credit_notes where invoice_id = inv.id and idempotency_key = p_idempotency_key;
  if found then return cn; end if;

  if inv.lifecycle_status <> 'issued' then raise exception 'invoice_not_issued'; end if;
  if v_reason = '' then raise exception 'credit_reason_required'; end if;
  if char_length(v_reason) > 500 then raise exception 'credit_reason_too_long'; end if;

  select coalesce(sum(subtotal_minor), 0), coalesce(sum(discount_minor), 0), coalesce(sum(tax_minor), 0)
    into v_prior_sub, v_prior_disc, v_prior_tax
    from public.credit_notes where invoice_id = inv.id;
  if v_prior_sub >= inv.subtotal_minor then raise exception 'invoice_fully_credited'; end if;

  if p_credit_all then
    if v_prior_sub = 0 then
      for it in select * from public.invoice_items where invoice_id = inv.id order by sort_order loop
        v_lines := v_lines || jsonb_build_object('invoice_item_id', it.id, 'description', it.description,
          'quantity', it.quantity, 'unit_price_minor', it.unit_price_minor, 'line_total_minor', it.line_total_minor);
      end loop;
    else
      v_lines := jsonb_build_array(jsonb_build_object('invoice_item_id', null,
        'description', 'Remaining balance of invoice ' || inv.invoice_number,
        'quantity', 1, 'unit_price_minor', inv.subtotal_minor - v_prior_sub, 'line_total_minor', inv.subtotal_minor - v_prior_sub));
    end if;
  else
    if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'credit_items_invalid'; end if;
    if jsonb_array_length(p_items) > 100 then raise exception 'too_many_items'; end if;
    for elem in select * from jsonb_array_elements(p_items) loop
      if jsonb_typeof(elem) <> 'object' then raise exception 'credit_items_invalid'; end if;
      if elem ? 'invoice_item_id' and jsonb_typeof(elem -> 'invoice_item_id') = 'string' then
        begin
          v_item := (elem ->> 'invoice_item_id')::uuid;
          v_qty := (elem ->> 'quantity')::numeric;
        exception when others then raise exception 'credit_items_invalid';
        end;
        select * into it from public.invoice_items where id = v_item and invoice_id = inv.id;
        if not found then raise exception 'credit_items_invalid'; end if;
        if v_qty is null or v_qty <= 0 or v_qty > it.quantity or v_qty <> round(v_qty, 3) then raise exception 'credit_quantity_invalid'; end if;
        v_desc := it.description; v_price := it.unit_price_minor;
      else
        begin
          v_desc := btrim(elem ->> 'description');
          v_price := (elem ->> 'unit_price_minor')::bigint;
        exception when others then raise exception 'credit_items_invalid';
        end;
        if v_desc is null or v_desc = '' or char_length(v_desc) > 1000 then raise exception 'credit_items_invalid'; end if;
        if v_price is null or v_price <= 0 then raise exception 'credit_amount_invalid'; end if;
        v_item := null; v_qty := 1;
      end if;
      v_line := public.round_half_up(v_qty * v_price);
      v_lines := v_lines || jsonb_build_object('invoice_item_id', v_item, 'description', v_desc,
        'quantity', v_qty, 'unit_price_minor', v_price, 'line_total_minor', v_line);
    end loop;
  end if;

  select coalesce(sum((l ->> 'line_total_minor')::bigint), 0) into v_sub from jsonb_array_elements(v_lines) l;
  if v_sub <= 0 then raise exception 'credit_total_not_positive'; end if;

  -- Cumulative rounding: the same formula as recalc_draft_totals, applied to everything credited so far.
  v_cum_sub := v_prior_sub + v_sub;
  if v_cum_sub > inv.subtotal_minor then raise exception 'credit_exceeds_invoice'; end if;
  v_cum_disc := public.round_half_up(v_cum_sub::numeric * inv.discount_bp / 10000);
  v_cum_tax := public.round_half_up((v_cum_sub - v_cum_disc)::numeric * inv.tax_rate_bp / 10000);
  v_disc := v_cum_disc - v_prior_disc;
  v_tax := v_cum_tax - v_prior_tax;

  select * into biz from public.businesses where id = inv.business_id for update;
  v_number := biz.credit_note_prefix || lpad(biz.next_credit_note_number::text, 6, '0');
  update public.businesses set next_credit_note_number = next_credit_note_number + 1 where id = biz.id;

  insert into public.credit_notes (business_id, invoice_id, credit_note_number, invoice_number, reason, currency,
    discount_bp, tax_rate_bp, gst_registered, subtotal_minor, discount_minor, tax_minor, total_minor,
    business_snapshot, customer_snapshot, idempotency_key)
  values (inv.business_id, inv.id, v_number, inv.invoice_number, v_reason, inv.currency,
    inv.discount_bp, inv.tax_rate_bp, inv.gst_registered, v_sub, v_disc, v_tax, v_sub - v_disc + v_tax,
    inv.business_snapshot, inv.customer_snapshot, p_idempotency_key)
  returning * into cn;

  for elem in select * from jsonb_array_elements(v_lines) loop
    insert into public.credit_note_items (credit_note_id, invoice_item_id, description, quantity, unit_price_minor, line_total_minor, sort_order)
    values (cn.id, nullif(elem ->> 'invoice_item_id', '')::uuid, elem ->> 'description', (elem ->> 'quantity')::numeric,
      (elem ->> 'unit_price_minor')::bigint, (elem ->> 'line_total_minor')::bigint, v_order);
    v_order := v_order + 1;
  end loop;

  update public.invoices set credited_minor = credited_minor + cn.total_minor where id = inv.id;
  return cn;
end $$;

revoke all on function public.issue_credit_note(uuid, text, text, jsonb, boolean) from public, anon;
grant execute on function public.issue_credit_note(uuid, text, text, jsonb, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Payments are capped at what is still owed after credits. Same signature and grants as before.
-- ---------------------------------------------------------------------------
create or replace function public.record_payment(
  p_invoice_id uuid,
  p_amount_minor bigint,
  p_payment_date date,
  p_payment_method text,
  p_reference text default null,
  p_notes text default null,
  p_idempotency_key text default null
) returns public.payments
language plpgsql security definer set search_path = '' as $$
declare
  inv public.invoices;
  pay public.payments;
begin
  select * into inv from public.invoices where id = p_invoice_id for update;
  if not found or not public.is_business_owner(inv.business_id) then
    raise exception 'invoice_not_found';
  end if;

  if p_idempotency_key is not null then
    select * into pay from public.payments
     where invoice_id = inv.id and idempotency_key = p_idempotency_key;
    if found then return pay; end if;
  end if;

  if inv.lifecycle_status <> 'issued' then raise exception 'invoice_not_issued'; end if;
  if p_amount_minor is null or p_amount_minor <= 0 then raise exception 'payment_amount_invalid'; end if;
  if p_payment_date is null or p_payment_date > public.nz_today() then
    raise exception 'payment_date_invalid';
  end if;
  if inv.amount_paid_minor + p_amount_minor > inv.total_minor - inv.credited_minor then
    raise exception 'payment_exceeds_balance';
  end if;

  insert into public.payments (invoice_id, amount_minor, payment_date, payment_method, reference, notes, idempotency_key)
  values (inv.id, p_amount_minor, p_payment_date, p_payment_method, p_reference, p_notes, p_idempotency_key)
  returning * into pay;

  update public.invoices set amount_paid_minor = amount_paid_minor + p_amount_minor where id = inv.id;
  return pay;
end $$;

-- An invoice with credits can't be cancelled: the credit note is the correction.
create or replace function public.cancel_invoice(p_invoice_id uuid) returns public.invoices
language plpgsql security definer set search_path = '' as $$
declare inv public.invoices;
begin
  select * into inv from public.invoices where id = p_invoice_id for update;
  if not found or not public.is_business_owner(inv.business_id) then
    raise exception 'invoice_not_found';
  end if;
  if inv.lifecycle_status <> 'issued' then raise exception 'invoice_not_issued'; end if;
  if inv.amount_paid_minor > 0 then raise exception 'invoice_has_payments'; end if;
  if inv.credited_minor > 0 then raise exception 'invoice_has_credits'; end if;

  update public.invoices
     set lifecycle_status = 'cancelled', cancelled_at = now()
   where id = inv.id returning * into inv;
  return inv;
end $$;

-- ---------------------------------------------------------------------------
-- Display status with credits. i.* now includes credited_minor, so the view is recreated.
-- Order: cancelled, draft, credit_owed, credited, paid, overdue, partially_paid, sent, issued
-- (mirrored by deriveDisplayStatus in TS).
-- ---------------------------------------------------------------------------
drop view public.invoice_summaries;
create view public.invoice_summaries with (security_invoker = true) as
select
  i.*,
  coalesce(i.customer_snapshot ->> 'name', c.name) as customer_name,
  (i.total_minor - i.credited_minor - i.amount_paid_minor) as outstanding_minor,
  case
    when i.lifecycle_status = 'cancelled' then 'cancelled'
    when i.lifecycle_status = 'draft' then 'draft'
    when i.amount_paid_minor > i.total_minor - i.credited_minor then 'credit_owed'
    when i.credited_minor >= i.total_minor then 'credited'
    when i.amount_paid_minor >= i.total_minor - i.credited_minor then 'paid'
    when i.due_date < public.nz_today() then 'overdue'
    when i.amount_paid_minor > 0 then 'partially_paid'
    when i.delivery_status = 'accepted' then 'sent'
    else 'issued'
  end as display_status
from public.invoices i
join public.customers c on c.id = i.customer_id;

revoke all on public.invoice_summaries from anon, authenticated;
grant select on public.invoice_summaries to authenticated;

-- ---------------------------------------------------------------------------
-- Dashboard: invoiced net of credit notes (by credit note date); outstanding counts only positive balances.
-- ---------------------------------------------------------------------------
create or replace function public.dashboard_metrics(p_from date default null, p_to date default null)
returns table (
  invoiced_minor bigint, invoiced_count bigint,
  received_minor bigint,
  outstanding_minor bigint, outstanding_count bigint,
  overdue_minor bigint, overdue_count bigint
)
language sql stable security invoker set search_path = '' as $$
  select
    ((select coalesce(sum(total_minor), 0) from public.invoices
       where lifecycle_status = 'issued' and (p_from is null or issue_date >= p_from) and (p_to is null or issue_date <= p_to))
     - (select coalesce(sum(total_minor), 0) from public.credit_notes
       where (p_from is null or credit_date >= p_from) and (p_to is null or credit_date <= p_to)))::bigint,
    (select count(*) from public.invoices
      where lifecycle_status = 'issued' and (p_from is null or issue_date >= p_from) and (p_to is null or issue_date <= p_to)),
    (select coalesce(sum(amount_minor), 0)::bigint from public.payments
      where reversed_at is null and (p_from is null or payment_date >= p_from) and (p_to is null or payment_date <= p_to)),
    (select coalesce(sum(total_minor - credited_minor - amount_paid_minor), 0)::bigint from public.invoices
      where lifecycle_status = 'issued' and total_minor - credited_minor > amount_paid_minor),
    (select count(*) from public.invoices
      where lifecycle_status = 'issued' and total_minor - credited_minor > amount_paid_minor),
    (select coalesce(sum(outstanding_minor), 0)::bigint from public.invoice_summaries where display_status = 'overdue'),
    (select count(*) from public.invoice_summaries where display_status = 'overdue');
$$;
