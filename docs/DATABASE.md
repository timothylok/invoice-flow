# Database

Migrations in `supabase/migrations/` (applied in order; applied to local and to the cloud project `invoice-flow` as of 2026-12-22).

| Migration | Adds |
|---|---|
| `…01_core_schema` | tables, RLS, view, signup trigger, issue/cancel/payment/send functions, logo bucket |
| `…02_invoice_engine` | `recalc_draft_totals`, `save_draft_invoice`, stricter `issue_invoice` (snapshots) |
| `…03_payment_idempotency` | `payments.idempotency_key`, new `record_payment` signature |
| `…04_dashboard_metrics` | `dashboard_metrics(p_from, p_to)` (SECURITY INVOKER) |
| `20261225000001_credit_notes` | `credit_notes`, `credit_note_items` (read-only for users, RLS by business); `invoices.credited_minor` (≤ total); `businesses.credit_note_prefix`/`next_credit_note_number`; `issue_credit_note` (SECURITY DEFINER; locks invoice then business; idempotent per (invoice, key); cumulative rounding on the invoice's own discount and GST rate); `record_payment` capped at total − credited − paid; `cancel_invoice` refuses credits; `invoice_summaries` recreated with outstanding = total − credited − paid and display statuses `credited` and `credit_owed`; `dashboard_metrics` invoiced is net of credit notes by credit date, outstanding counts only positive balances. Invariant: `credited_minor` = sum of the invoice's credit note totals |
| `20261224000001_payment_reversal` | `payments.reversed_at`/`reversal_reason`; `reverse_payment(payment_id, reason)` (SECURITY DEFINER, authenticated only; locks the invoice, subtracts from `amount_paid_minor`, idempotent); `dashboard_metrics` received now excludes reversed payments. Invariant: `amount_paid_minor` = sum of non-reversed payments |
| `20261224000002_email_failed_suppressed` | `email_delivery_events.kind` also allows `failed` and `suppressed`; `record_email_delivery_event` accepts them (same signature and grants) |
| `20261223000001_email_delivery_events` | `email_delivery_events` (provider delivered/delayed/bounced/complained per send; unique provider event id; RLS select for the owning business only) and `record_email_delivery_event` (SECURITY DEFINER, executable by `service_role` only); message-id indexes on both send-event tables |
| `20261222000001_quotes` | quotes/estimates: `quotes`, `quote_items`, `quote_email_events`, `quote_summaries`, quote RPCs; business `quote_prefix`, `next_quote_number`, `default_quote_validity_days` (14); shared email rate limit |

## Tables
`profiles` (1:1 with auth user) · `businesses` (settings, GST, bank, next invoice number) · `customers` (archive, never hard-delete while invoiced) · `catalogue_items` · `invoices` · `invoice_items` · `payments` · `invoice_email_events`. View `invoice_summaries` adds `customer_name`, `outstanding_minor`, `display_status` (security_invoker). `quotes` (kind quote|estimate; status draft|issued|accepted|declined; `converted_invoice_id`) · `quote_items` · `quote_email_events`; view `quote_summaries` (display status incl. expired/converted).

## Key constraints
- `unique (business_id, invoice_number)`; `total = subtotal − discount + tax`; `amount_paid ≤ total`; issued invoices must have a number.
- Customers: `ON DELETE RESTRICT` from invoices.
- `unique (invoice_id, idempotency_key)` on email events and payments.
- Triggers freeze issued invoices and their items, and finalised quotes and their items.
- `unique (business_id, quote_number)`; `converted_invoice_id` unique, only on accepted quotes (`ON DELETE SET NULL`: deleting the draft invoice allows converting again).

## Functions (all `search_path = ''`, ownership-checked, not executable by `anon`)
`save_draft_invoice` (caller rights) · `issue_invoice` · `cancel_invoice` (refused if payments exist) · `record_payment` · `reverse_payment` · `issue_credit_note` · `request_invoice_send` / `finish_invoice_send` (20 sends/business/hour) · `dashboard_metrics` · `save_draft_quote` (caller rights) · `issue_quote` · `decide_quote` · `convert_quote_to_invoice` (idempotent) · `request_quote_send` / `finish_quote_send`. The 20 sends/hour limit counts invoice and quote emails together.

## Storage
Private bucket `business-logos`, path `{business_id}/logo`; PNG/JPEG/WebP only (checked by magic bytes), ≤ 1 MB; policies tie access to the owner.

## Rules of thumb
Grants are column-level for writes. After any migration run `npm run db:reset` then `npm run db:types`, and add a tenant-isolation test for anything new.
