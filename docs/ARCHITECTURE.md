# Architecture

## Shape
Browser/mobile client → Next.js (pages, server actions, `/api/v1` route handlers) → services → Supabase Postgres (RLS + SQL functions). One service layer feeds both the web UI and the REST API, so a future Expo app gets identical behaviour.

## Principles
- **The database is the authority for money and state.** Totals, invoice numbers, status changes and payments are computed/enforced in SQL (`recalc_draft_totals`, `issue_invoice`, `cancel_invoice`, `record_payment`, `reverse_payment`, `issue_credit_note`, request/finish send). TypeScript `calculateTotals` exists only for the live preview; integration tests prove it matches SQL on edge cases and random invoices. Change both together.
- **Tenant isolation by RLS.** Every request runs as the signed-in user with the publishable key. The secret key is used only in tests. Ownership is checked in policies and in every SECURITY DEFINER function.
- **Money** is integer minor units; GST rate in basis points; half-up rounding; quantity in thousandths. No floats.
- **Status model.** Stored: `lifecycle_status` (draft | issued | cancelled) and `delivery_status` (not_sent | send_requested | accepted | failed). Displayed status (paid, partially paid, overdue, sent…) is derived by the `invoice_summaries` view and mirrored by `deriveDisplayStatus`. "Today" is Pacific/Auckland.
- **Immutability.** Issued invoices are frozen by triggers; fix by cancelling. Drafts have no number; numbers are allocated at issue under a row lock, so they are unique and gap-free.
- **Idempotency.** Send (per invoice+key) and payments (per invoice+key) record the attempt first; a repeat returns the original outcome and does nothing.

## Modules
- `features/invoices/domain`: `calculateTotals`, `deriveDisplayStatus`, `formatInvoiceNumber`, quantity parsing, `buildInvoiceViewModel` (shared by the page, the PDF and the email), identifier prompt for supplies over $1,000.
- `features/dashboard/period.ts`: NZ financial-year periods.
- `lib/email`: provider interface with `resend` (REST, `Idempotency-Key`), `mock`, and `disabled`.
- `lib/pdf`: react-pdf template (Google Sans Flex, OFL, for macrons; Regular + Bold), rendered on demand, never stored.
- `lib/api`: `withAuth` (cookie or Bearer), `{data}` / `{error}` envelope, Zod parsing.
- `proxy.ts`: default-deny route protection and session refresh (Next 16's replacement for middleware).

## Web rendering notes
`cacheComponents` and `partialPrefetching` are off: they kept hidden pages mounted and broke sign-out. Re-test before enabling.
