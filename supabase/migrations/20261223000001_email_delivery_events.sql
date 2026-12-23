-- Delivery outcomes reported by the email provider's webhook (delivered, delayed, bounced, complained).
--
-- "accepted" on invoice_email_events / quote_email_events still only means the provider took the message.
-- These rows are what the provider reported afterwards. They are written ONLY by the webhook route, through
-- record_email_delivery_event (service role). Users can read the ones for their own business and nothing else.

create index invoice_email_events_message_idx on public.invoice_email_events (provider_message_id) where provider_message_id is not null;
create index quote_email_events_message_idx on public.quote_email_events (provider_message_id) where provider_message_id is not null;

create table public.email_delivery_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  invoice_email_event_id uuid references public.invoice_email_events (id) on delete cascade,
  quote_email_event_id uuid references public.quote_email_events (id) on delete cascade,
  provider_event_id text not null check (char_length(provider_event_id) between 1 and 200),
  provider_message_id text not null check (char_length(provider_message_id) between 1 and 200),
  kind text not null check (kind in ('delivered', 'delayed', 'bounced', 'complained')),
  detail text check (char_length(detail) <= 100),
  occurred_at timestamptz not null,
  created_at timestamptz not null default now(),
  -- A provider retry or replay carries the same event id: it must never create a second row.
  constraint email_delivery_events_provider_event_unique unique (provider_event_id),
  constraint email_delivery_events_one_parent check ((invoice_email_event_id is null) <> (quote_email_event_id is null))
);
create index email_delivery_events_invoice_idx on public.email_delivery_events (invoice_email_event_id) where invoice_email_event_id is not null;
create index email_delivery_events_quote_idx on public.email_delivery_events (quote_email_event_id) where quote_email_event_id is not null;

alter table public.email_delivery_events enable row level security;
create policy email_delivery_events_select on public.email_delivery_events for select to authenticated
  using (public.is_business_owner(business_id));

revoke all on public.email_delivery_events from anon, authenticated;
grant select on public.email_delivery_events to authenticated;

-- Records one provider event against the send it belongs to. Returns 'recorded', 'duplicate' (this provider
-- event id was already stored) or 'unmatched' (no send of ours has that provider message id: nothing is stored).
create function public.record_email_delivery_event(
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
  if p_kind not in ('delivered', 'delayed', 'bounced', 'complained') then raise exception 'kind_invalid'; end if;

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

-- New functions are executable by everyone by default: lock this one to the service role.
revoke all on function public.record_email_delivery_event(text, text, text, timestamptz, text) from public, anon, authenticated;
grant execute on function public.record_email_delivery_event(text, text, text, timestamptz, text) to service_role;
