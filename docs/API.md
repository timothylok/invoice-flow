# REST API (`/api/v1`)

**Auth:** session cookie (web) or `Authorization: Bearer <Supabase access token>` (native). Sign in with Supabase Auth directly to get a token. Unauthenticated → 401. Another user's record → 404.

**Envelope:** success `{ "data": …, "meta"?: … }`; failure `{ "error": { "code", "message", "details"? } }`. Codes: `unauthorized` 401, `forbidden` 403, `not_found` 404, `validation_failed` 422 (details = `[{path,message}]`), `conflict` 409, `rate_limited` 429, `bad_request` 400, `unavailable` 503, `internal` 500. Ids that aren't UUIDs → 404. Lists: `?page&pageSize` (≤100) with `meta`.

Money is integer cents; rates are basis points (1500 = 15%); dates `YYYY-MM-DD`. Clients **cannot** set totals, tax, numbers, status or business id: they are ignored/computed server-side.

| Method & path | Purpose |
|---|---|
| `GET/PATCH /business` | settings (name, GST, bank, prefix, terms…) |
| `GET/POST /customers`, `GET/PATCH /customers/:id` | customers; `PATCH {archived}` archives/restores; `?q=&archived=true` |
| `GET/POST /items`, `GET/PATCH /items/:id` | catalogue items |
| `GET /invoices` | list; `?q&status&customer_id&sort&page` |
| `POST /invoices` | create draft `{customer_id, issue_date, due_date, discount_bp?, notes?, payment_instructions?, items[≤100]}` |
| `GET/PUT/DELETE /invoices/:id` | read; replace a draft; delete a draft |
| `POST /invoices/:id/issue` | allocate number, snapshot, freeze |
| `POST /invoices/:id/cancel` | cancel (no payments or credit notes allowed) |
| `GET/POST /invoices/:id/credit-notes` | list; issue `{reason, idempotency_key, credit_all?: true, items?: [{invoice_item_id, quantity} \| {description, unit_price_minor}]}`. Numbered and frozen immediately; repeat with the same key returns the first. 422 over-credit/bad lines/missing reason, 409 not issued or fully credited |
| `GET /credit-notes/:id`, `GET /credit-notes/:id/pdf` | a credit note with its lines; the PDF (`?download=1` to download) |
| `GET /invoices/:id/pdf` | PDF; `?download=1` for attachment. Not for drafts |
| `POST /invoices/:id/send` | `{recipient_email, message?, idempotency_key}`; repeat with the same key never re-sends; 503 if email isn't configured |
| `GET /invoices/:id/emails` | send history; each entry has `delivery` (`delivered`, `delayed`, `bounced`, `complained`, `failed`, `suppressed` or null; worst wins: bounced > suppressed > failed > complained > delivered > delayed) from the provider webhook |
| `GET/POST /invoices/:id/payments` | (payments are capped at total − credited − paid) list (reversed ones carry `reversed_at`, `reversal_reason`); record `{amount_minor, payment_date, payment_method, reference?, notes?, idempotency_key}` |
| `POST /invoices/:id/payments/:paymentId/reverse` | reverse a payment `{reason?}` (≤500 chars); idempotent, the first reversal stands; 404 if not yours or not on that invoice |
| `GET /quotes` | list; `?q&status&customer_id&sort&page` (status: draft, issued, sent, accepted, declined, expired, converted) |
| `POST /quotes` | create draft `{customer_id, kind: quote\|estimate, issue_date, expiry_date, discount_bp?, notes?, items[≤100]}` |
| `GET/PUT/DELETE /quotes/:id` | read; replace a draft; delete a draft |
| `POST /quotes/:id/issue` | finalise: allocate quote number (own sequence), snapshot, freeze |
| `POST /quotes/:id/decision` | `{decision: accepted\|declined}`; same answer again is a no-op; expired quotes can't be accepted |
| `POST /quotes/:id/convert` | accepted quote → draft invoice `{invoice_id}`; repeats return the same invoice |
| `POST /webhooks/resend` | **Not for clients.** Resend delivery events, authenticated by Svix signature (`svix-id`/`svix-timestamp`/`svix-signature`, 5-minute window), no session. Replays are harmless. 401 bad signature, 503 not configured |
| `GET /quotes/:id/pdf`, `POST /quotes/:id/send`, `GET /quotes/:id/emails` | as for invoices (send limit shared with invoices) |
| `GET /dashboard` | `?period=fy\|last_fy\|month\|last12\|all` |

Not in the API yet: logo upload (web server action only), account sign-up/sign-in (use Supabase Auth).
