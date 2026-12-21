-- Quotes and estimates: priced before the job, converted to a draft invoice once accepted.
-- Separate tables on purpose: invoice numbering, immutability, payments and dashboard maths stay untouched.
-- kind = 'quote' (fixed price) or 'estimate' (approximate); same lifecycle, different wording on the PDF.

alter table public.businesses
  add column quote_prefix text not null default 'QU-' check (char_length(quote_prefix) <= 10),
  add column next_quote_number integer not null default 1 check (next_quote_number >= 1),
  add column default_quote_validity_days integer not null default 14 check (default_quote_validity_days between 1 and 365);

grant update (quote_prefix, default_quote_validity_days) on public.businesses to authenticated;

create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete restrict,
  kind text not null default 'quote' check (kind in ('quote', 'estimate')),
  -- Drafts have no number. It is allocated atomically by issue_quote().
  quote_number text,
  issue_date date not null default public.nz_today(),
  expiry_date date not null default public.nz_today(),
  currency text not null default 'NZD' check (currency ~ '^[A-Z]{3}$'),
  status text not null default 'draft' check (status in ('draft', 'issued', 'accepted', 'declined')),
  delivery_status text not null default 'not_sent'
    check (delivery_status in ('not_sent', 'send_requested', 'accepted', 'failed')),
  discount_bp integer not null default 0 check (discount_bp between 0 and 10000),
  tax_rate_bp integer not null default 0 check (tax_rate_bp between 0 and 10000),
  gst_registered boolean not null default false,
  subtotal_minor bigint not null default 0 check (subtotal_minor >= 0),
  discount_minor bigint not null default 0 check (discount_minor >= 0),
  tax_minor bigint not null default 0 check (tax_minor >= 0),
  total_minor bigint not null default 0 check (total_minor >= 0),
  notes text,
  business_snapshot jsonb,
  customer_snapshot jsonb,
  issued_at timestamptz,
  decided_at timestamptz,
  -- Set once by convert_quote_to_invoice. If that draft invoice is deleted, the quote can be converted again.
  converted_invoice_id uuid unique references public.invoices (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint quotes_expiry_after_issue check (expiry_date >= issue_date),
  constraint quotes_total_consistent check (total_minor = subtotal_minor - discount_minor + tax_minor),
  constraint quotes_issued_has_number check (status = 'draft' or quote_number is not null),
  constraint quotes_converted_only_accepted check (converted_invoice_id is null or status = 'accepted'),
  constraint quotes_unique_number unique (business_id, quote_number)
);
create index quotes_business_status_idx on public.quotes (business_id, status, expiry_date);
create index quotes_customer_idx on public.quotes (customer_id);

create table public.quote_items (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.quotes (id) on delete cascade,
  description text not null check (char_length(description) between 1 and 1000),
  quantity numeric(12, 3) not null check (quantity > 0),
  unit_price_minor bigint not null check (unit_price_minor >= 0),
  line_total_minor bigint not null default 0 check (line_total_minor >= 0),
  sort_order integer not null default 0
);
create index quote_items_quote_idx on public.quote_items (quote_id, sort_order);

create table public.quote_email_events (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.quotes (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  recipient_email text not null,
  message text,
  provider_message_id text,
  status text not null default 'requested' check (status in ('requested', 'accepted', 'failed')),
  error_message text,
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 128),
  created_at timestamptz not null default now(),
  constraint quote_email_events_idempotent unique (quote_id, idempotency_key)
);
create index quote_email_events_business_time_idx on public.quote_email_events (business_id, created_at desc);

create trigger set_updated_at before update on public.quotes for each row execute function public.set_updated_at();

create function public.is_quote_owner(p_quote_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.quotes q join public.businesses b on b.id = q.business_id
    where q.id = p_quote_id and b.owner_id = (select auth.uid())
  )
$$;

-- Once a quote leaves draft its content is frozen (status changes go through the RPCs below).
create function public.guard_quote_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.status <> 'draft' and (
    old.business_id, old.customer_id, old.kind, old.issue_date, old.expiry_date, old.currency,
    old.discount_bp, old.tax_rate_bp, old.subtotal_minor, old.discount_minor, old.tax_minor, old.total_minor, old.notes
  ) is distinct from (
    new.business_id, new.customer_id, new.kind, new.issue_date, new.expiry_date, new.currency,
    new.discount_bp, new.tax_rate_bp, new.subtotal_minor, new.discount_minor, new.tax_minor, new.total_minor, new.notes
  ) then
    raise exception 'quote_locked' using hint = 'Finalised quotes cannot be edited.';
  end if;
  return new;
end $$;
create trigger guard_quote_update before update on public.quotes
  for each row execute function public.guard_quote_update();

create function public.guard_quote_items() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_status text;
begin
  select status into v_status from public.quotes where id = coalesce(new.quote_id, old.quote_id);
  if v_status is not null and v_status <> 'draft' then
    raise exception 'quote_locked' using hint = 'Line items of a finalised quote cannot change.';
  end if;
  if tg_op = 'UPDATE' and new.quote_id <> old.quote_id then
    raise exception 'quote_locked' using hint = 'Line items cannot move between quotes.';
  end if;
  return coalesce(new, old);
end $$;
create trigger guard_quote_items before insert or update or delete on public.quote_items
  for each row execute function public.guard_quote_items();

-- Display status, mirrored by deriveQuoteStatus in src/features/quotes/domain/status.ts.
create view public.quote_summaries with (security_invoker = true) as
select
  q.*,
  coalesce(q.customer_snapshot ->> 'name', c.name) as customer_name,
  case
    when q.status = 'draft' then 'draft'
    when q.converted_invoice_id is not null then 'converted'
    when q.status = 'accepted' then 'accepted'
    when q.status = 'declined' then 'declined'
    when q.expiry_date < public.nz_today() then 'expired'
    when q.delivery_status = 'accepted' then 'sent'
    else 'issued'
  end as display_status
from public.quotes q
join public.customers c on c.id = q.customer_id;

alter table public.quotes enable row level security;
alter table public.quote_items enable row level security;
alter table public.quote_email_events enable row level security;

create policy quotes_select on public.quotes for select to authenticated
  using (public.is_business_owner(business_id));
create policy quotes_insert on public.quotes for insert to authenticated
  with check (
    public.is_business_owner(business_id)
    and exists (select 1 from public.customers c where c.id = customer_id and c.business_id = quotes.business_id)
  );
create policy quotes_update on public.quotes for update to authenticated
  using (public.is_business_owner(business_id))
  with check (
    public.is_business_owner(business_id)
    and exists (select 1 from public.customers c where c.id = customer_id and c.business_id = quotes.business_id)
  );
create policy quotes_delete on public.quotes for delete to authenticated
  using (public.is_business_owner(business_id) and status = 'draft');
create policy quote_items_all on public.quote_items for all to authenticated
  using (public.is_quote_owner(quote_id)) with check (public.is_quote_owner(quote_id));
create policy quote_email_events_select on public.quote_email_events for select to authenticated
  using (public.is_business_owner(business_id));

revoke all on public.quotes, public.quote_items, public.quote_email_events, public.quote_summaries from anon, authenticated;
grant select, delete on public.quotes to authenticated;
grant insert (business_id, customer_id, kind, issue_date, expiry_date, currency, discount_bp, notes) on public.quotes to authenticated;
grant update (customer_id, kind, issue_date, expiry_date, discount_bp, notes) on public.quotes to authenticated;
grant select, insert, update, delete on public.quote_items to authenticated;
grant select on public.quote_email_events to authenticated;
grant select on public.quote_summaries to authenticated;

-- Same maths as recalc_draft_totals (and calculateTotals in TS): half up at line, discount and GST.
create function public.recalc_draft_quote_totals(p_quote_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  q public.quotes;
  biz public.businesses;
  v_subtotal bigint;
  v_discount bigint;
  v_rate integer;
  v_tax bigint;
begin
  select * into q from public.quotes where id = p_quote_id;
  if not found or not public.is_business_owner(q.business_id) then raise exception 'quote_not_found'; end if;
  if q.status <> 'draft' then raise exception 'quote_not_draft'; end if;
  select * into biz from public.businesses where id = q.business_id;

  update public.quote_items set line_total_minor = public.round_half_up(quantity * unit_price_minor) where quote_id = q.id;
  select coalesce(sum(line_total_minor), 0) into v_subtotal from public.quote_items where quote_id = q.id;
  v_discount := public.round_half_up(v_subtotal::numeric * q.discount_bp / 10000);
  v_rate := case when biz.gst_registered then biz.gst_rate_bp else 0 end;
  v_tax := public.round_half_up((v_subtotal - v_discount)::numeric * v_rate / 10000);

  update public.quotes set
    tax_rate_bp = v_rate, gst_registered = biz.gst_registered, currency = biz.currency,
    subtotal_minor = v_subtotal, discount_minor = v_discount, tax_minor = v_tax,
    total_minor = v_subtotal - v_discount + v_tax
  where id = q.id;
end $$;

-- Create (p_quote_id null) or replace a draft quote with its lines, atomically. Runs as the caller (RLS applies).
create function public.save_draft_quote(
  p_quote_id uuid,
  p_customer_id uuid,
  p_kind text,
  p_issue_date date,
  p_expiry_date date,
  p_discount_bp integer,
  p_notes text,
  p_items jsonb
) returns public.quotes
language plpgsql set search_path = '' as $$
declare
  q public.quotes;
  cust public.customers;
  it jsonb;
  i integer := 0;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' then raise exception 'items_invalid'; end if;
  if jsonb_array_length(p_items) > 100 then raise exception 'too_many_items'; end if;

  select * into cust from public.customers where id = p_customer_id;
  if not found then raise exception 'customer_not_found'; end if;

  if p_quote_id is null then
    if cust.archived_at is not null then raise exception 'customer_archived'; end if;
    insert into public.quotes (business_id, customer_id, kind, issue_date, expiry_date, discount_bp, notes)
    values (cust.business_id, p_customer_id, p_kind, p_issue_date, p_expiry_date, p_discount_bp, nullif(btrim(p_notes), ''))
    returning * into q;
  else
    select * into q from public.quotes where id = p_quote_id for update;
    if not found then raise exception 'quote_not_found'; end if;
    if q.status <> 'draft' then raise exception 'quote_not_draft'; end if;
    if q.business_id <> cust.business_id then raise exception 'customer_not_found'; end if;
    if cust.archived_at is not null and q.customer_id <> p_customer_id then raise exception 'customer_archived'; end if;
    update public.quotes set
      customer_id = p_customer_id, kind = p_kind, issue_date = p_issue_date, expiry_date = p_expiry_date,
      discount_bp = p_discount_bp, notes = nullif(btrim(p_notes), '')
    where id = q.id;
    delete from public.quote_items where quote_id = q.id;
  end if;

  for it in select * from jsonb_array_elements(p_items) loop
    insert into public.quote_items (quote_id, description, quantity, unit_price_minor, sort_order)
    values (q.id, it ->> 'description', (it ->> 'quantity')::numeric, (it ->> 'unit_price_minor')::bigint, i);
    i := i + 1;
  end loop;

  perform public.recalc_draft_quote_totals(q.id);
  select * into q from public.quotes where id = q.id;
  return q;
end $$;

-- Finalise a draft: recompute totals, allocate the next quote number (own sequence), snapshot, lock.
create function public.issue_quote(p_quote_id uuid) returns public.quotes
language plpgsql security definer set search_path = '' as $$
declare
  q public.quotes;
  biz public.businesses;
  cust public.customers;
  v_items integer;
  v_number text;
begin
  select * into q from public.quotes where id = p_quote_id for update;
  if not found or not public.is_business_owner(q.business_id) then raise exception 'quote_not_found'; end if;
  if q.status <> 'draft' then raise exception 'quote_not_draft'; end if;

  select * into biz from public.businesses where id = q.business_id for update;
  select * into cust from public.customers where id = q.customer_id;

  select count(*) into v_items from public.quote_items where quote_id = q.id;
  if v_items = 0 then raise exception 'quote_has_no_items'; end if;
  perform public.recalc_draft_quote_totals(q.id);
  select * into q from public.quotes where id = q.id;
  if q.subtotal_minor <= 0 then raise exception 'quote_total_not_positive'; end if;

  v_number := biz.quote_prefix || lpad(biz.next_quote_number::text, 6, '0');
  update public.businesses set next_quote_number = next_quote_number + 1 where id = biz.id;

  -- No bank details: a quote does not ask for payment.
  update public.quotes set
    quote_number = v_number,
    status = 'issued',
    issued_at = now(),
    business_snapshot = jsonb_build_object(
      'name', biz.name, 'contact_person', biz.contact_person, 'email', biz.email,
      'phone', biz.phone, 'address', biz.address, 'website', biz.website,
      'logo_path', biz.logo_path, 'gst_registered', biz.gst_registered, 'gst_number', biz.gst_number
    ),
    customer_snapshot = jsonb_build_object(
      'name', cust.name, 'company_name', cust.company_name, 'email', cust.email,
      'phone', cust.phone, 'billing_address', cust.billing_address
    )
  where id = q.id
  returning * into q;
  return q;
end $$;

-- Record the client's answer. Only a finalised, undecided quote can be decided; an expired one can't be accepted.
create function public.decide_quote(p_quote_id uuid, p_decision text) returns public.quotes
language plpgsql security definer set search_path = '' as $$
declare q public.quotes;
begin
  if p_decision not in ('accepted', 'declined') then raise exception 'decision_invalid'; end if;
  select * into q from public.quotes where id = p_quote_id for update;
  if not found or not public.is_business_owner(q.business_id) then raise exception 'quote_not_found'; end if;
  if q.status = p_decision then return q; end if; -- repeat click: same answer, no change
  if q.status <> 'issued' then raise exception 'quote_not_open'; end if;
  if p_decision = 'accepted' and q.expiry_date < public.nz_today() then raise exception 'quote_expired'; end if;
  update public.quotes set status = p_decision, decided_at = now() where id = q.id returning * into q;
  return q;
end $$;

-- Turn an accepted quote into a DRAFT invoice (editable for variations before issuing).
-- Idempotent: the quote row lock plus converted_invoice_id mean repeats return the same invoice.
create function public.convert_quote_to_invoice(p_quote_id uuid) returns public.invoices
language plpgsql security definer set search_path = '' as $$
declare
  q public.quotes;
  biz public.businesses;
  inv public.invoices;
begin
  select * into q from public.quotes where id = p_quote_id for update;
  if not found or not public.is_business_owner(q.business_id) then raise exception 'quote_not_found'; end if;
  if q.status <> 'accepted' then raise exception 'quote_not_accepted'; end if;
  if q.converted_invoice_id is not null then
    select * into inv from public.invoices where id = q.converted_invoice_id;
    return inv;
  end if;

  select * into biz from public.businesses where id = q.business_id;
  insert into public.invoices (business_id, customer_id, issue_date, due_date, discount_bp, notes)
  values (q.business_id, q.customer_id, public.nz_today(), public.nz_today() + biz.default_payment_terms, q.discount_bp, q.notes)
  returning * into inv;
  insert into public.invoice_items (invoice_id, description, quantity, unit_price_minor, sort_order)
  select inv.id, description, quantity, unit_price_minor, sort_order from public.quote_items where quote_id = q.id;
  perform public.recalc_draft_totals(inv.id);

  update public.quotes set converted_invoice_id = inv.id where id = q.id;
  select * into inv from public.invoices where id = inv.id;
  return inv;
end $$;

-- Email sends: the hourly limit is shared by invoices and quotes (20 per business per hour in total).
create or replace function public.recent_email_count(p_business_id uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.invoice_email_events where business_id = p_business_id and created_at > now() - interval '1 hour')
       + (select count(*) from public.quote_email_events where business_id = p_business_id and created_at > now() - interval '1 hour')
$$;

create or replace function public.request_invoice_send(
  p_invoice_id uuid,
  p_recipient text,
  p_idempotency_key text,
  p_message text default null
) returns table (event_id uuid, created boolean, status text)
language plpgsql security definer set search_path = '' as $$
declare
  inv public.invoices;
  ev public.invoice_email_events;
begin
  select * into inv from public.invoices where id = p_invoice_id for update;
  if not found or not public.is_business_owner(inv.business_id) then raise exception 'invoice_not_found'; end if;
  if inv.lifecycle_status <> 'issued' then raise exception 'invoice_not_issued'; end if;

  select * into ev from public.invoice_email_events where invoice_id = inv.id and idempotency_key = p_idempotency_key;
  if found then
    return query select ev.id, false, ev.status;
    return;
  end if;
  if public.recent_email_count(inv.business_id) >= 20 then raise exception 'rate_limited'; end if;

  insert into public.invoice_email_events (invoice_id, business_id, recipient_email, message, idempotency_key)
  values (inv.id, inv.business_id, p_recipient, p_message, p_idempotency_key)
  returning * into ev;
  update public.invoices set delivery_status = 'send_requested' where id = inv.id and delivery_status <> 'accepted';
  return query select ev.id, true, ev.status;
end $$;

create function public.request_quote_send(
  p_quote_id uuid,
  p_recipient text,
  p_idempotency_key text,
  p_message text default null
) returns table (event_id uuid, created boolean, status text)
language plpgsql security definer set search_path = '' as $$
declare
  q public.quotes;
  ev public.quote_email_events;
begin
  select * into q from public.quotes where id = p_quote_id for update;
  if not found or not public.is_business_owner(q.business_id) then raise exception 'quote_not_found'; end if;
  if q.status = 'draft' then raise exception 'quote_not_issued'; end if;

  select * into ev from public.quote_email_events where quote_id = q.id and idempotency_key = p_idempotency_key;
  if found then
    return query select ev.id, false, ev.status;
    return;
  end if;
  if public.recent_email_count(q.business_id) >= 20 then raise exception 'rate_limited'; end if;

  insert into public.quote_email_events (quote_id, business_id, recipient_email, message, idempotency_key)
  values (q.id, q.business_id, p_recipient, p_message, p_idempotency_key)
  returning * into ev;
  update public.quotes set delivery_status = 'send_requested' where id = q.id and delivery_status <> 'accepted';
  return query select ev.id, true, ev.status;
end $$;

create function public.finish_quote_send(
  p_event_id uuid,
  p_status text,
  p_provider_message_id text default null,
  p_error text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare ev public.quote_email_events;
begin
  if p_status not in ('accepted', 'failed') then raise exception 'status_invalid'; end if;
  select * into ev from public.quote_email_events where id = p_event_id for update;
  if not found or not public.is_business_owner(ev.business_id) then raise exception 'event_not_found'; end if;
  if ev.status <> 'requested' then return; end if;
  update public.quote_email_events
     set status = p_status, provider_message_id = p_provider_message_id, error_message = left(p_error, 500)
   where id = ev.id;
  update public.quotes
     set delivery_status = case when p_status = 'accepted' or delivery_status = 'accepted' then 'accepted' else 'failed' end
   where id = ev.quote_id;
end $$;

revoke all on function
  public.is_quote_owner(uuid),
  public.recalc_draft_quote_totals(uuid),
  public.save_draft_quote(uuid, uuid, text, date, date, integer, text, jsonb),
  public.issue_quote(uuid),
  public.decide_quote(uuid, text),
  public.convert_quote_to_invoice(uuid),
  public.recent_email_count(uuid),
  public.request_invoice_send(uuid, text, text, text),
  public.request_quote_send(uuid, text, text, text),
  public.finish_quote_send(uuid, text, text, text)
from public, anon;
grant execute on function
  public.is_quote_owner(uuid),
  public.recalc_draft_quote_totals(uuid),
  public.save_draft_quote(uuid, uuid, text, date, date, integer, text, jsonb),
  public.issue_quote(uuid),
  public.decide_quote(uuid, text),
  public.convert_quote_to_invoice(uuid),
  public.request_invoice_send(uuid, text, text, text),
  public.request_quote_send(uuid, text, text, text),
  public.finish_quote_send(uuid, text, text, text)
to authenticated;
