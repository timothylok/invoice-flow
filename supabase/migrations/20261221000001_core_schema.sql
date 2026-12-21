-- InvoiceFlow core schema.
-- Money is stored as integer minor units (cents). Rates are basis points (1500 = 15%).
-- Display status (paid / overdue / ...) is DERIVED, never stored: see invoice_summaries.
-- Writes that must be atomic or must not be client-controlled go through the
-- SECURITY DEFINER functions at the bottom (issue / cancel / payment / email send).

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- "Today" for all business rules is New Zealand local time.
create function public.nz_today() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'Pacific/Auckland')::date
$$;

-- Half-up rounding for non-negative values. Mirrors roundHalfUp in src/lib/money.
create function public.round_half_up(x numeric) returns bigint
language sql immutable set search_path = '' as $$
  select floor(x + 0.5)::bigint
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  contact_person text,
  email text,
  phone text,
  address text,
  website text,
  logo_path text,
  gst_registered boolean not null default false,
  gst_number text,
  gst_rate_bp integer not null default 1500 check (gst_rate_bp between 0 and 10000),
  currency text not null default 'NZD' check (currency ~ '^[A-Z]{3}$'),
  bank_account_name text,
  bank_account_number text,
  payment_instructions text,
  invoice_prefix text not null default 'INV-' check (char_length(invoice_prefix) <= 10),
  next_invoice_number integer not null default 1 check (next_invoice_number >= 1),
  default_payment_terms integer not null default 14 check (default_payment_terms between 0 and 365),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- MVP: one business per user. Drop this index to allow several later.
create unique index businesses_one_per_owner on public.businesses (owner_id);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  company_name text,
  email text,
  phone text,
  billing_address text,
  notes text,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index customers_business_idx on public.customers (business_id, archived_at);

create table public.catalogue_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  description text,
  unit_price_minor bigint not null check (unit_price_minor >= 0),
  unit_type text not null default 'each',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index catalogue_items_business_idx on public.catalogue_items (business_id, active);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete restrict,
  -- Drafts have no number. It is allocated atomically by issue_invoice().
  invoice_number text,
  issue_date date not null default public.nz_today(),
  due_date date not null default public.nz_today(),
  currency text not null default 'NZD' check (currency ~ '^[A-Z]{3}$'),
  lifecycle_status text not null default 'draft'
    check (lifecycle_status in ('draft', 'issued', 'cancelled')),
  delivery_status text not null default 'not_sent'
    check (delivery_status in ('not_sent', 'send_requested', 'accepted', 'failed')),
  discount_bp integer not null default 0 check (discount_bp between 0 and 10000),
  tax_rate_bp integer not null default 0 check (tax_rate_bp between 0 and 10000),
  gst_registered boolean not null default false,
  subtotal_minor bigint not null default 0 check (subtotal_minor >= 0),
  discount_minor bigint not null default 0 check (discount_minor >= 0),
  tax_minor bigint not null default 0 check (tax_minor >= 0),
  total_minor bigint not null default 0 check (total_minor >= 0),
  amount_paid_minor bigint not null default 0 check (amount_paid_minor >= 0),
  notes text,
  payment_instructions text,
  business_snapshot jsonb,
  customer_snapshot jsonb,
  issued_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint invoices_due_after_issue check (due_date >= issue_date),
  constraint invoices_total_consistent check (total_minor = subtotal_minor - discount_minor + tax_minor),
  constraint invoices_paid_within_total check (amount_paid_minor <= total_minor),
  constraint invoices_issued_has_number check (lifecycle_status = 'draft' or invoice_number is not null),
  constraint invoices_unique_number unique (business_id, invoice_number)
);
create index invoices_business_status_idx on public.invoices (business_id, lifecycle_status, due_date);
create index invoices_customer_idx on public.invoices (customer_id);

create table public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  description text not null check (char_length(description) between 1 and 1000),
  quantity numeric(12, 3) not null check (quantity > 0),
  unit_price_minor bigint not null check (unit_price_minor >= 0),
  line_total_minor bigint not null default 0 check (line_total_minor >= 0),
  sort_order integer not null default 0
);
create index invoice_items_invoice_idx on public.invoice_items (invoice_id, sort_order);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  amount_minor bigint not null check (amount_minor > 0),
  payment_date date not null,
  payment_method text not null check (payment_method in ('bank_transfer', 'cash', 'card', 'other')),
  reference text,
  notes text,
  created_at timestamptz not null default now()
);
create index payments_invoice_idx on public.payments (invoice_id, payment_date);

create table public.invoice_email_events (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  recipient_email text not null,
  message text,
  provider_message_id text,
  status text not null default 'requested' check (status in ('requested', 'accepted', 'failed')),
  error_message text,
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 128),
  created_at timestamptz not null default now(),
  constraint email_events_idempotent unique (invoice_id, idempotency_key)
);
create index email_events_business_time_idx on public.invoice_email_events (business_id, created_at desc);

create trigger set_updated_at before update on public.profiles for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.businesses for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.customers for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.catalogue_items for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.invoices for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Ownership helpers (used by RLS). SECURITY DEFINER so policies on child tables
-- don't recurse through RLS on businesses/invoices.
-- ---------------------------------------------------------------------------

create function public.is_business_owner(p_business_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.businesses b
    where b.id = p_business_id and b.owner_id = (select auth.uid())
  )
$$;

create function public.is_invoice_owner(p_invoice_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.invoices i
    join public.businesses b on b.id = i.business_id
    where i.id = p_invoice_id and b.owner_id = (select auth.uid())
  )
$$;

-- ---------------------------------------------------------------------------
-- Sign-up: profile + the user's single business
-- ---------------------------------------------------------------------------

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, nullif(new.raw_user_meta_data ->> 'full_name', ''));

  insert into public.businesses (owner_id, name, email)
  values (
    new.id,
    coalesce(nullif(left(new.raw_user_meta_data ->> 'business_name', 200), ''), 'My business'),
    new.email
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Immutability guards
-- ---------------------------------------------------------------------------

-- Once an invoice leaves draft, the client-editable financial columns are frozen.
-- (Status, number, paid amount, snapshots are only reachable through the RPCs below
-- because authenticated has no column grant on them.)
create function public.guard_invoice_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.lifecycle_status <> 'draft' and (
    old.business_id, old.customer_id, old.issue_date, old.due_date, old.currency,
    old.discount_bp, old.tax_rate_bp, old.subtotal_minor, old.discount_minor,
    old.tax_minor, old.total_minor, old.notes, old.payment_instructions
  ) is distinct from (
    new.business_id, new.customer_id, new.issue_date, new.due_date, new.currency,
    new.discount_bp, new.tax_rate_bp, new.subtotal_minor, new.discount_minor,
    new.tax_minor, new.total_minor, new.notes, new.payment_instructions
  ) then
    raise exception 'invoice_locked' using hint = 'Issued invoices cannot be edited.';
  end if;
  return new;
end $$;

create trigger guard_invoice_update before update on public.invoices
  for each row execute function public.guard_invoice_update();

create function public.guard_invoice_items() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_invoice_id uuid := coalesce(new.invoice_id, old.invoice_id);
  v_status text;
begin
  select lifecycle_status into v_status from public.invoices where id = v_invoice_id;
  -- v_status is null when the parent is already gone (cascade delete): allow.
  if v_status is not null and v_status <> 'draft' then
    raise exception 'invoice_locked' using hint = 'Line items of an issued invoice cannot change.';
  end if;
  if tg_op = 'UPDATE' and new.invoice_id <> old.invoice_id then
    raise exception 'invoice_locked' using hint = 'Line items cannot move between invoices.';
  end if;
  return coalesce(new, old);
end $$;

create trigger guard_invoice_items before insert or update or delete on public.invoice_items
  for each row execute function public.guard_invoice_items();

-- ---------------------------------------------------------------------------
-- Display status (single source for filters/sorting; mirrored by deriveDisplayStatus in TS)
-- ---------------------------------------------------------------------------

create view public.invoice_summaries with (security_invoker = true) as
select
  i.*,
  coalesce(i.customer_snapshot ->> 'name', c.name) as customer_name,
  (i.total_minor - i.amount_paid_minor) as outstanding_minor,
  case
    when i.lifecycle_status = 'cancelled' then 'cancelled'
    when i.lifecycle_status = 'draft' then 'draft'
    when i.amount_paid_minor >= i.total_minor then 'paid'
    when i.due_date < public.nz_today() then 'overdue'
    when i.amount_paid_minor > 0 then 'partially_paid'
    when i.delivery_status = 'accepted' then 'sent'
    else 'issued'
  end as display_status
from public.invoices i
join public.customers c on c.id = i.customer_id;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.businesses enable row level security;
alter table public.customers enable row level security;
alter table public.catalogue_items enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.payments enable row level security;
alter table public.invoice_email_events enable row level security;

create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy businesses_select on public.businesses for select to authenticated
  using (owner_id = (select auth.uid()));
create policy businesses_update on public.businesses for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

create policy customers_all on public.customers for all to authenticated
  using (public.is_business_owner(business_id)) with check (public.is_business_owner(business_id));

create policy catalogue_items_all on public.catalogue_items for all to authenticated
  using (public.is_business_owner(business_id)) with check (public.is_business_owner(business_id));

create policy invoices_select on public.invoices for select to authenticated
  using (public.is_business_owner(business_id));
create policy invoices_insert on public.invoices for insert to authenticated
  with check (
    public.is_business_owner(business_id)
    and exists (select 1 from public.customers c where c.id = customer_id and c.business_id = invoices.business_id)
  );
create policy invoices_update on public.invoices for update to authenticated
  using (public.is_business_owner(business_id))
  with check (
    public.is_business_owner(business_id)
    and exists (select 1 from public.customers c where c.id = customer_id and c.business_id = invoices.business_id)
  );
create policy invoices_delete on public.invoices for delete to authenticated
  using (public.is_business_owner(business_id) and lifecycle_status = 'draft');

create policy invoice_items_all on public.invoice_items for all to authenticated
  using (public.is_invoice_owner(invoice_id)) with check (public.is_invoice_owner(invoice_id));

create policy payments_select on public.payments for select to authenticated
  using (public.is_invoice_owner(invoice_id));

create policy email_events_select on public.invoice_email_events for select to authenticated
  using (public.is_business_owner(business_id));

-- ---------------------------------------------------------------------------
-- Privileges: default privileges grant everything to anon/authenticated. Start
-- from nothing and grant only what the app needs.
-- ---------------------------------------------------------------------------

revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

grant select on public.profiles to authenticated;
grant update (full_name) on public.profiles to authenticated;

grant select on public.businesses to authenticated;
grant update (
  name, contact_person, email, phone, address, website, logo_path, gst_registered,
  gst_number, gst_rate_bp, currency, bank_account_name, bank_account_number,
  payment_instructions, invoice_prefix, default_payment_terms
) on public.businesses to authenticated;

grant select, insert, update, delete on public.customers to authenticated;
grant select, insert, update, delete on public.catalogue_items to authenticated;

grant select, delete on public.invoices to authenticated;
grant insert (
  business_id, customer_id, issue_date, due_date, currency, discount_bp, tax_rate_bp,
  subtotal_minor, discount_minor, tax_minor, total_minor, notes, payment_instructions
) on public.invoices to authenticated;
grant update (
  customer_id, issue_date, due_date, currency, discount_bp, tax_rate_bp,
  subtotal_minor, discount_minor, tax_minor, total_minor, notes, payment_instructions
) on public.invoices to authenticated;

grant select, insert, update, delete on public.invoice_items to authenticated;
grant select on public.payments to authenticated;
grant select on public.invoice_email_events to authenticated;
grant select on public.invoice_summaries to authenticated;

grant execute on function public.is_business_owner(uuid), public.is_invoice_owner(uuid),
  public.nz_today(), public.round_half_up(numeric) to authenticated;

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

-- Issue a draft: recompute every total on the server, allocate the next invoice
-- number, snapshot business + customer, and lock the invoice.
create function public.issue_invoice(p_invoice_id uuid) returns public.invoices
language plpgsql security definer set search_path = '' as $$
declare
  inv public.invoices;
  biz public.businesses;
  cust public.customers;
  v_items integer;
  v_subtotal bigint;
  v_discount bigint;
  v_rate integer;
  v_tax bigint;
  v_number text;
begin
  select * into inv from public.invoices where id = p_invoice_id for update;
  if not found or not public.is_business_owner(inv.business_id) then
    raise exception 'invoice_not_found';
  end if;
  if inv.lifecycle_status <> 'draft' then
    raise exception 'invoice_not_draft';
  end if;

  -- Lock the business row: serialises number allocation per business.
  select * into biz from public.businesses where id = inv.business_id for update;
  select * into cust from public.customers where id = inv.customer_id;

  update public.invoice_items
     set line_total_minor = public.round_half_up(quantity * unit_price_minor)
   where invoice_id = inv.id;

  select count(*), coalesce(sum(line_total_minor), 0)
    into v_items, v_subtotal
    from public.invoice_items where invoice_id = inv.id;

  if v_items = 0 then raise exception 'invoice_has_no_items'; end if;
  if v_subtotal <= 0 then raise exception 'invoice_total_not_positive'; end if;

  v_discount := public.round_half_up(v_subtotal::numeric * inv.discount_bp / 10000);
  v_rate := case when biz.gst_registered then inv.tax_rate_bp else 0 end;
  v_tax := public.round_half_up((v_subtotal - v_discount)::numeric * v_rate / 10000);

  v_number := biz.invoice_prefix || lpad(biz.next_invoice_number::text, 6, '0');
  update public.businesses set next_invoice_number = next_invoice_number + 1 where id = biz.id;

  update public.invoices set
    invoice_number = v_number,
    lifecycle_status = 'issued',
    issued_at = now(),
    tax_rate_bp = v_rate,
    gst_registered = biz.gst_registered,
    subtotal_minor = v_subtotal,
    discount_minor = v_discount,
    tax_minor = v_tax,
    total_minor = v_subtotal - v_discount + v_tax,
    payment_instructions = coalesce(nullif(inv.payment_instructions, ''), biz.payment_instructions),
    business_snapshot = jsonb_build_object(
      'name', biz.name, 'contact_person', biz.contact_person, 'email', biz.email,
      'phone', biz.phone, 'address', biz.address, 'website', biz.website,
      'logo_path', biz.logo_path, 'gst_registered', biz.gst_registered,
      'gst_number', biz.gst_number, 'bank_account_name', biz.bank_account_name,
      'bank_account_number', biz.bank_account_number
    ),
    customer_snapshot = jsonb_build_object(
      'name', cust.name, 'company_name', cust.company_name, 'email', cust.email,
      'phone', cust.phone, 'billing_address', cust.billing_address
    )
  where id = inv.id
  returning * into inv;

  return inv;
end $$;

-- Cancel an issued invoice. Refuses if money was recorded: refunds are out of MVP scope.
create function public.cancel_invoice(p_invoice_id uuid) returns public.invoices
language plpgsql security definer set search_path = '' as $$
declare inv public.invoices;
begin
  select * into inv from public.invoices where id = p_invoice_id for update;
  if not found or not public.is_business_owner(inv.business_id) then
    raise exception 'invoice_not_found';
  end if;
  if inv.lifecycle_status <> 'issued' then raise exception 'invoice_not_issued'; end if;
  if inv.amount_paid_minor > 0 then raise exception 'invoice_has_payments'; end if;

  update public.invoices
     set lifecycle_status = 'cancelled', cancelled_at = now()
   where id = inv.id returning * into inv;
  return inv;
end $$;

-- Record a payment. Locks the invoice so concurrent payments cannot overpay.
create function public.record_payment(
  p_invoice_id uuid,
  p_amount_minor bigint,
  p_payment_date date,
  p_payment_method text,
  p_reference text default null,
  p_notes text default null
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
  if inv.lifecycle_status <> 'issued' then raise exception 'invoice_not_issued'; end if;
  if p_amount_minor is null or p_amount_minor <= 0 then raise exception 'payment_amount_invalid'; end if;
  if p_payment_date is null or p_payment_date > public.nz_today() then
    raise exception 'payment_date_invalid';
  end if;
  if inv.amount_paid_minor + p_amount_minor > inv.total_minor then
    raise exception 'payment_exceeds_balance';
  end if;

  insert into public.payments (invoice_id, amount_minor, payment_date, payment_method, reference, notes)
  values (inv.id, p_amount_minor, p_payment_date, p_payment_method, p_reference, p_notes)
  returning * into pay;

  update public.invoices set amount_paid_minor = amount_paid_minor + p_amount_minor where id = inv.id;
  return pay;
end $$;

-- Start an email send. Idempotent per (invoice, key); rate limited per business.
-- Returns created = false when the key was already used (caller must NOT send again).
create function public.request_invoice_send(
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
  if not found or not public.is_business_owner(inv.business_id) then
    raise exception 'invoice_not_found';
  end if;
  if inv.lifecycle_status <> 'issued' then raise exception 'invoice_not_issued'; end if;

  select * into ev from public.invoice_email_events
   where invoice_id = inv.id and idempotency_key = p_idempotency_key;
  if found then
    return query select ev.id, false, ev.status;
    return;
  end if;

  if (select count(*) from public.invoice_email_events
       where business_id = inv.business_id and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'rate_limited';
  end if;

  insert into public.invoice_email_events (invoice_id, business_id, recipient_email, message, idempotency_key)
  values (inv.id, inv.business_id, p_recipient, p_message, p_idempotency_key)
  returning * into ev;

  update public.invoices set delivery_status = 'send_requested'
   where id = inv.id and delivery_status <> 'accepted';

  return query select ev.id, true, ev.status;
end $$;

-- Record the provider outcome. "accepted" means the provider took the message,
-- NOT that the recipient received it.
create function public.finish_invoice_send(
  p_event_id uuid,
  p_status text,
  p_provider_message_id text default null,
  p_error text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare ev public.invoice_email_events;
begin
  if p_status not in ('accepted', 'failed') then raise exception 'status_invalid'; end if;
  select * into ev from public.invoice_email_events where id = p_event_id for update;
  if not found or not public.is_business_owner(ev.business_id) then
    raise exception 'event_not_found';
  end if;
  if ev.status <> 'requested' then return; end if;

  update public.invoice_email_events
     set status = p_status, provider_message_id = p_provider_message_id, error_message = left(p_error, 500)
   where id = ev.id;

  update public.invoices
     set delivery_status = case when p_status = 'accepted' then 'accepted' else
           case when delivery_status = 'accepted' then 'accepted' else 'failed' end end
   where id = ev.invoice_id;
end $$;

grant execute on function
  public.issue_invoice(uuid),
  public.cancel_invoice(uuid),
  public.record_payment(uuid, bigint, date, text, text, text),
  public.request_invoice_send(uuid, text, text, text),
  public.finish_invoice_send(uuid, text, text, text)
to authenticated;

-- ---------------------------------------------------------------------------
-- Storage: private bucket for business logos, path = {business_id}/{file}
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('business-logos', 'business-logos', false, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = 1048576,
      allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];

create function public.logo_path_owner(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when (storage.foldername(p_name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then public.is_business_owner(((storage.foldername(p_name))[1])::uuid)
    else false
  end
$$;
grant execute on function public.logo_path_owner(text) to authenticated;

create policy logos_select on storage.objects for select to authenticated
  using (bucket_id = 'business-logos' and public.logo_path_owner(name));
create policy logos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'business-logos' and public.logo_path_owner(name));
create policy logos_update on storage.objects for update to authenticated
  using (bucket_id = 'business-logos' and public.logo_path_owner(name))
  with check (bucket_id = 'business-logos' and public.logo_path_owner(name));
create policy logos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'business-logos' and public.logo_path_owner(name));
