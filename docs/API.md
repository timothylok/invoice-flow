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
| `POST /invoices/:id/cancel` | cancel (no payments allowed) |
| `GET /invoices/:id/pdf` | PDF; `?download=1` for attachment. Not for drafts |
| `POST /invoices/:id/send` | `{recipient_email, message?, idempotency_key}`; repeat with the same key never re-sends; 503 if email isn't configured |
| `GET /invoices/:id/emails` | send history |
| `GET/POST /invoices/:id/payments` | list; record `{amount_minor, payment_date, payment_method, reference?, notes?, idempotency_key}` |
| `GET /dashboard` | `?period=fy\|last_fy\|month\|last12\|all` |

Not in the API yet: logo upload (web server action only), account sign-up/sign-in (use Supabase Auth).
