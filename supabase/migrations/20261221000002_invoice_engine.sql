-- Invoicing engine: server-side totals for drafts, atomic draft save, issue uses the same maths.
-- The client never sends totals or a tax rate: both come from the items and the business settings.

-- Recomputes line totals and invoice totals for a DRAFT from its items and the business's GST setting.
-- Rounding: half up at every step (line, discount, GST). Mirrors calculateTotals in
-- src/features/invoices/domain/calculate.ts: keep them in step (parity test enforces it).
create function public.recalc_draft_totals(p_invoice_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  inv public.invoices;
  biz public.businesses;
  v_subtotal bigint;
  v_discount bigint;
  v_rate integer;
  v_tax bigint;
begin
  select * into inv from public.invoices where id = p_invoice_id;
  if not found or not public.is_business_owner(inv.business_id) then
    raise exception 'invoice_not_found';
  end if;
  if inv.lifecycle_status <> 'draft' then raise exception 'invoice_not_draft'; end if;
  select * into biz from public.businesses where id = inv.business_id;

  update public.invoice_items
     set line_total_minor = public.round_half_up(quantity * unit_price_minor)
   where invoice_id = inv.id;
  select coalesce(sum(line_total_minor), 0) into v_subtotal from public.invoice_items where invoice_id = inv.id;

  v_discount := public.round_half_up(v_subtotal::numeric * inv.discount_bp / 10000);
  v_rate := case when biz.gst_registered then biz.gst_rate_bp else 0 end;
  v_tax := public.round_half_up((v_subtotal - v_discount)::numeric * v_rate / 10000);

  update public.invoices set
    tax_rate_bp = v_rate,
    gst_registered = biz.gst_registered,
    subtotal_minor = v_subtotal,
    discount_minor = v_discount,
    tax_minor = v_tax,
    total_minor = v_subtotal - v_discount + v_tax
  where id = inv.id;
end $$;

-- Create or replace a draft together with its line items, atomically.
-- Runs as the caller (RLS applies). p_invoice_id null = create.
create function public.save_draft_invoice(
  p_invoice_id uuid,
  p_customer_id uuid,
  p_issue_date date,
  p_due_date date,
  p_discount_bp integer,
  p_notes text,
  p_payment_instructions text,
  p_items jsonb
) returns public.invoices
language plpgsql set search_path = '' as $$
declare
  inv public.invoices;
  cust public.customers;
  it jsonb;
  i integer := 0;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' then raise exception 'items_invalid'; end if;
  if jsonb_array_length(p_items) > 100 then raise exception 'too_many_items'; end if;

  select * into cust from public.customers where id = p_customer_id;
  if not found then raise exception 'customer_not_found'; end if;

  if p_invoice_id is null then
    if cust.archived_at is not null then raise exception 'customer_archived'; end if;
    insert into public.invoices (business_id, customer_id, issue_date, due_date, discount_bp, notes, payment_instructions)
    values (cust.business_id, p_customer_id, p_issue_date, p_due_date, p_discount_bp,
            nullif(btrim(p_notes), ''), nullif(btrim(p_payment_instructions), ''))
    returning * into inv;
  else
    select * into inv from public.invoices where id = p_invoice_id for update;
    if not found then raise exception 'invoice_not_found'; end if;
    if inv.lifecycle_status <> 'draft' then raise exception 'invoice_not_draft'; end if;
    if inv.business_id <> cust.business_id then raise exception 'customer_not_found'; end if;
    -- An archived customer can stay on a draft that already had them, but can't be newly chosen.
    if cust.archived_at is not null and inv.customer_id <> p_customer_id then raise exception 'customer_archived'; end if;
    update public.invoices set
      customer_id = p_customer_id, issue_date = p_issue_date, due_date = p_due_date,
      discount_bp = p_discount_bp, notes = nullif(btrim(p_notes), ''),
      payment_instructions = nullif(btrim(p_payment_instructions), '')
    where id = inv.id;
    delete from public.invoice_items where invoice_id = inv.id;
  end if;

  for it in select * from jsonb_array_elements(p_items) loop
    insert into public.invoice_items (invoice_id, description, quantity, unit_price_minor, sort_order)
    values (inv.id, it ->> 'description', (it ->> 'quantity')::numeric, (it ->> 'unit_price_minor')::bigint, i);
    i := i + 1;
  end loop;

  perform public.recalc_draft_totals(inv.id);
  select * into inv from public.invoices where id = inv.id;
  return inv;
end $$;

-- Issue now reuses recalc_draft_totals, so a draft's totals and the issued totals cannot differ.
create or replace function public.issue_invoice(p_invoice_id uuid) returns public.invoices
language plpgsql security definer set search_path = '' as $$
declare
  inv public.invoices;
  biz public.businesses;
  cust public.customers;
  v_items integer;
  v_number text;
begin
  select * into inv from public.invoices where id = p_invoice_id for update;
  if not found or not public.is_business_owner(inv.business_id) then
    raise exception 'invoice_not_found';
  end if;
  if inv.lifecycle_status <> 'draft' then raise exception 'invoice_not_draft'; end if;

  -- Lock the business row: serialises number allocation per business.
  select * into biz from public.businesses where id = inv.business_id for update;
  select * into cust from public.customers where id = inv.customer_id;

  select count(*) into v_items from public.invoice_items where invoice_id = inv.id;
  if v_items = 0 then raise exception 'invoice_has_no_items'; end if;

  perform public.recalc_draft_totals(inv.id);
  select * into inv from public.invoices where id = inv.id;
  if inv.subtotal_minor <= 0 then raise exception 'invoice_total_not_positive'; end if;

  v_number := biz.invoice_prefix || lpad(biz.next_invoice_number::text, 6, '0');
  update public.businesses set next_invoice_number = next_invoice_number + 1 where id = biz.id;

  update public.invoices set
    invoice_number = v_number,
    lifecycle_status = 'issued',
    issued_at = now(),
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

-- New functions default to executable by anon/public: lock them down.
revoke all on function public.recalc_draft_totals(uuid) from public, anon;
revoke all on function public.save_draft_invoice(uuid, uuid, date, date, integer, text, text, jsonb) from public, anon;
revoke all on function public.issue_invoice(uuid) from public, anon;
grant execute on function public.recalc_draft_totals(uuid) to authenticated;
grant execute on function public.save_draft_invoice(uuid, uuid, date, date, integer, text, text, jsonb) to authenticated;
grant execute on function public.issue_invoice(uuid) to authenticated;
