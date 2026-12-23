-- Track two more provider outcomes: 'failed' (the provider could not send it, e.g. a quota) and 'suppressed'
-- (the provider refused because the address is on its suppression list after an earlier bounce or complaint).
-- Both mean the message never left, so they rank above 'delivered' in the shown state.
-- Only the provider's short machine code is stored as detail (e.g. reached_daily_quota, OnAccountSuppressionList);
-- free-text messages are never stored.

alter table public.email_delivery_events drop constraint email_delivery_events_kind_check;
alter table public.email_delivery_events add constraint email_delivery_events_kind_check
  check (kind in ('delivered', 'delayed', 'bounced', 'complained', 'failed', 'suppressed'));

-- Same signature, so the existing grants (service_role only) are kept.
create or replace function public.record_email_delivery_event(
  p_provider_event_id text,
  p_provider_message_id text,
  p_kind text,
  p_occurred_at timestamptz,
  p_detail text default null
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  inv public.invoice_email_events;
  qte public.quote_email_events;
  n integer;
begin
  if p_kind not in ('delivered', 'delayed', 'bounced', 'complained', 'failed', 'suppressed') then raise exception 'kind_invalid'; end if;

  select * into inv from public.invoice_email_events where provider_message_id = p_provider_message_id limit 1;
  if found then
    insert into public.email_delivery_events (business_id, invoice_email_event_id, provider_event_id, provider_message_id, kind, detail, occurred_at)
    values (inv.business_id, inv.id, p_provider_event_id, p_provider_message_id, p_kind, left(p_detail, 100), p_occurred_at)
    on conflict (provider_event_id) do nothing;
    get diagnostics n = row_count;
    return case when n = 1 then 'recorded' else 'duplicate' end;
  end if;

  select * into qte from public.quote_email_events where provider_message_id = p_provider_message_id limit 1;
  if found then
    insert into public.email_delivery_events (business_id, quote_email_event_id, provider_event_id, provider_message_id, kind, detail, occurred_at)
    values (qte.business_id, qte.id, p_provider_event_id, p_provider_message_id, p_kind, left(p_detail, 100), p_occurred_at)
    on conflict (provider_event_id) do nothing;
    get diagnostics n = row_count;
    return case when n = 1 then 'recorded' else 'duplicate' end;
  end if;

  return 'unmatched';
end $$;
