-- A double-click or a retry after a dropped response must not record a payment twice.
-- The client sends a key per payment attempt; the same (invoice, key) returns the original payment.
alter table public.payments add column idempotency_key text
  check (idempotency_key is null or char_length(idempotency_key) between 8 and 128);
alter table public.payments add constraint payments_idempotent unique (invoice_id, idempotency_key);

drop function public.record_payment(uuid, bigint, date, text, text, text);

create function public.record_payment(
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

  -- Replay of an earlier attempt: return it unchanged (checked under the invoice lock, so races are safe).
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
  if inv.amount_paid_minor + p_amount_minor > inv.total_minor then
    raise exception 'payment_exceeds_balance';
  end if;

  insert into public.payments (invoice_id, amount_minor, payment_date, payment_method, reference, notes, idempotency_key)
  values (inv.id, p_amount_minor, p_payment_date, p_payment_method, p_reference, p_notes, p_idempotency_key)
  returning * into pay;

  update public.invoices set amount_paid_minor = amount_paid_minor + p_amount_minor where id = inv.id;
  return pay;
end $$;

revoke all on function public.record_payment(uuid, bigint, date, text, text, text, text) from public, anon;
grant execute on function public.record_payment(uuid, bigint, date, text, text, text, text) to authenticated;
