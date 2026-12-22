# NOTES

## Current goal
Build the InvoiceFlow MVP per the approved plan:
`C:\Users\timlo\.claude\plans\glowing-hugging-pony-of-bfab9f6d-9c06-4d46-a5b6-3e33db0d275f.md`

## Progress
- [x] Phase 1 Foundation: Next 16.5.3 + Tailwind 4 + shadcn (base-nova, Base UI), Vitest 5, Playwright 1.66, app shell, `npm run verify`.
- [x] Phase 2 DB + auth: migration, RLS, RPCs, auth pages, proxy.ts, withAuth (cookie or bearer). 59 integration + 30 E2E tests.
- [x] Phase 3 Business settings + logo upload, customers CRUD/archive/search, catalogue items. REST: /api/v1/{business,customers,items}. 69 unit + 78 integration + 51 E2E.
- [ ] Phase 4 Invoicing engine
- [ ] Phase 5 PDF + email
- [ ] Phase 6 Payments
- [ ] Phase 7 Dashboard
- [ ] Phase 8 Quality + docs

## Decisions
- 2026-12-21: rules.md merged into CLAUDE.md and deleted. CLAUDE.md is the single rules source.
- 2026-12-21: Stack, schema design, rounding/GST rules, status model — see the plan file (items 1–15).
- Scaffolded in scratchpad then copied in, because create-next-app refuses a non-empty folder.
- Turned OFF Next 16's `cacheComponents` + `partialPrefetching` (scaffold defaults) in Phase 2. Why: with them on, Next keeps visited pages mounted-but-hidden (Activity): duplicate element ids broke label association and a signed-out user's dashboard stayed in the DOM; supabase-js's Date.now() also tripped prerender checks. The app is per-user dynamic, so it gains nothing. Don't re-enable without re-testing sign-out.
- Form fields use `useId()` for ids.
- shadcn default button/input heights raised to 40px (44px `lg`) for touch targets.
- `typecheck` runs `next typegen` first because `LayoutProps`/`PageProps` are generated globals.
- Vite's native `resolve.tsconfigPaths` used instead of the vite-tsconfig-paths plugin.
- shadcn 4 depends on the `cn` package (github.com/shadcn-ui/cn) — checked, legitimate.

- 2026-12-22: PDF font is Google Sans Flex 9pt Regular+Bold (OFL, supplied by Tim). Timeburner Bold was tried first and dropped: no macron glyphs.
- 2026-12-22: Quotes/estimates (Tim approved): separate tables (not a flag on invoices) so invoice numbering, immutability, payments and dashboard maths are untouched. Kind quote|estimate per document; tradie marks accepted/declined (no public client page); default validity 14 days (setting); own number sequence QU-; accepted quote converts to a DRAFT invoice, idempotently (quotes.converted_invoice_id; no source column on invoices). Expired quotes can't be accepted. Email limit 20/hour shared by invoices + quotes. The invoice editor/PDF/send dialog are shared via a `mode`/view-model labels.

- 2026-12-23: Login abuse protection = Cloudflare Turnstile (Tim approved the vendor). Supabase verifies the token (secret lives only in the Supabase dashboard); the app only passes `captchaToken`. Gate is off unless `NEXT_PUBLIC_TURNSTILE_SITE_KEY` is set. Widget is `interaction-only` so normal logins show nothing. Rollout order matters: deploy the site key first, then enable CAPTCHA in Supabase.

## Failed approaches
- `npm i -D vitest@5` with `@types/node@20` → ERESOLVE (vitest 5 peers `@types/node ^22`). Fixed by `@types/node@^22`.

## Blockers
- None. Docker Desktop 4.103 installed by Claude at D:\Docker (WSL data root D:\DockerData; Tim asked for D drive). Start it before `supabase start` (CLI at D:\Docker\resources\bin). Note: Docker's WSL VM disk may still live under the D: data root only if the installer honoured it; verify if C: fills.

## Next steps
- `npm run db:types` failed via npm on 2026-12-22 ("Must specify one of --local…"/"not running") while `npx supabase gen types typescript --schema public > src/types/database.ts` worked from bash with Docker on PATH. Use npx directly.
Next: MVP deployed at https://invoice.timlok.si (Vercel invoice-flow, Supabase cloud invoice-flow, repo pushed). Login/register/forgot-password are behind Cloudflare Turnstile (live; verified from a HAR of a real login). Resend and Supabase custom SMTP are now live and verified (see below). Open: Vercel Hobby terms, live journey test (settings, customer, estimate, invoice, PDF), optional nonce CSP. See docs/KNOWN_LIMITATIONS.md and the memory note reference-cloud-deployment.

Resend DONE 2026-12-23: domain timlok.si verified (Tokyo, tracking off, DNS-only records rsend/send CNAME + resend._domainkey TXT in Cloudflare, no receiving MX because Cloudflare Email Routing owns the root MX); sending-only key in Vercel Production and local .env (Tim pasted it, never in chat); Supabase custom SMTP saved. Verified live: invoice email with PDF received, signup confirmation, password reset. Gotcha: `RESEND_FROM_EMAIL` must be a bare address (the code adds the business name); a display name inside it gave Resend 422 on the first send, and the failed attempt stays in Email history. Preview has no email vars on purpose. Resend free-tier limits (about 3,000/month, 100/day) were researched, not verified. Hardening done the same day: firewall rule, enforcing static CSP, preview protection, Supabase rate limits, pearl URL removed (details in SESSIONS.md). Still open: Vercel Hobby commercial terms, live journey test, delete the HAR in Downloads, optional nonce CSP, Supabase emails/hour (30) review.
- Local Supabase config is supabase/config.jsonc (CLI now uses JSONC, not config.toml). Started with `npx supabase start -x vector,logflare,imgproxy,edge-runtime`; realtime disabled. Experimental faster stack NOT enabled (CLI suggests it; ask Tim first).

## Phase 2 design notes
- Privileges: default Supabase grants give anon/authenticated everything on new objects; the migration revokes all and re-grants per column. New tables/functions MUST get explicit grants (and revokes on functions) in their migration.
- Server-controlled columns (status, number, paid amount, snapshots, delivery_status, next_invoice_number) have no UPDATE/INSERT grant for `authenticated`; only SECURITY DEFINER RPCs write them.
- `guard_invoice_update` trigger freezes client-editable financial columns once an invoice leaves draft; `guard_invoice_items` does the same for line items.
- DB error messages are stable snake_case codes mapped to HTTP in `src/lib/api/response.ts` (`fromDbError`). Add new codes in both places.
- Display status lives in the `invoice_summaries` view; TS `deriveDisplayStatus` (Phase 4) must match it (order: cancelled, draft, paid, overdue, partially_paid, sent, issued).
- E2E/integration tests leave test users in the local DB; `npx supabase db reset` wipes them.
- Local Supabase is stopped when Docker stops; `npx supabase start -x vector,logflare,imgproxy,edge-runtime` restarts it (Docker CLI at D:\Docker\resources\bin must be on PATH).

## Phase 3 lessons (apply to every form from here on)
- **React 19 resets a form after EVERY action, including failed validation.** Forms must echo submitted non-secret values via `FormState.values` and use `fieldValue(state, key, saved)` for defaults, else users lose their typing. Never echo passwords.
- Do not make checkboxes/inputs controlled inside action forms (reset desyncs them from state). Use `defaultChecked` + `onChange` only for show/hide.
- Do not `key=` a form on `updated_at`: remounting drops the "saved" notice.
- Services (`src/services/*`) hold the logic; server actions and `/api/v1` route handlers are thin and share zod schemas in `src/lib/validation`. Form field names equal DB column names (except `unit_price`->`unit_price_minor`, `gst_rate`->`gst_rate_bp`, renamed in `zodFieldErrors`).
- Typed Supabase: `npm run db:types` regenerates `src/types/database.ts` after migrations.
- E2E: the overflow check compares against the configured viewport (emulated phones widen innerWidth). Don't navigate right after clicking a server-action button; wait for its redirect/response. A "saved" notice with identical text is not proof a second save finished.
- Search text goes through `ilikePattern` (strips filter syntax, escapes wildcards) before use in PostgREST `or()`.
- GST number: format-only validation (8-9 digits); IRD checksum NOT verified (list in KNOWN_LIMITATIONS).
- Logo: validated by magic bytes + 1 MB, stored at `{business_id}/logo` (no extension), private bucket, shown via 1-hour signed URL. next.config raises Server Action body limit to 2 MB for it.

## Phase 4 (invoicing engine) - done
- Totals are computed ONLY in SQL for persistence (`recalc_draft_totals`, shared by `save_draft_invoice` and `issue_invoice`); the client/API never send totals or tax. TS `calculateTotals` (BigInt, `src/features/invoices/domain`) powers the live preview and is proven identical by `tests/integration/invoice-engine.test.ts` (edge cases + 60 seeded random invoices, GST and non-GST; also TS `deriveDisplayStatus` vs the SQL view). Change one => change both.
- `save_draft_invoice` runs as the caller (RLS), replaces lines atomically; archived customers can't be newly chosen but stay on existing drafts.
- Editor (`src/app/(app)/invoices/invoice-editor.tsx`) is client-state, NOT a native form, so React 19 form reset doesn't apply. After "saved but issue failed" the action returns `savedId` and the editor reuses it, so a retry never creates a second draft. Success redirects.
- Issue/cancel/delete: second click to confirm (no browser dialogs). Concurrent issue of the same draft: exactly one wins (409 for the rest); concurrent issue of different drafts gives gap-free numbers (tested).
- $1,000 identifier prompt: `needsCustomerIdentifier` (strictly over, GST-inclusive total); prompt only, never blocks.
- tsconfig target raised to ES2020 for BigInt literals. `npm run db:types` now writes via a temp file so a failed generation can't empty `database.ts`.
- Customer picker caps at 100 active customers and catalogue at 100 items (limitation for KNOWN_LIMITATIONS).

## Phase 5 (PDF + email) lessons
- Built-in PDF fonts (Helvetica) DROP macrons ("Māori" -> "Mori"). We embed Google Sans Flex 9pt Regular+Bold (OFL, supplied by Tim) in `assets/fonts/`; bold covers macrons too. Traced into functions via `outputFileTracingIncludes`.
- `pdftotext` also drops them when extracting, which looked like a font bug; PyMuPDF extracts correctly. Check PDFs visually (pymupdf -> png), not just by text.
- Rendering a PDF inside the jsdom unit project corrupts it; render in node (integration project).
- react-pdf needs `flex: 1` (not flexGrow/flexShrink) for a wrapping description column, and a lineHeight on large titles.
- Send is idempotent by (invoice, key) in SQL; only the call that creates the event sends. Client keeps its key until a DEFINITE failure, then rotates it.
- Mock provider refuses recipients starting with "fail" (test hook). Email mode is `disabled` unless fully configured.
- WebP logos are skipped in the PDF (react-pdf supports PNG/JPEG only).
- Known gaps: crash between request and finish leaves event "requested" (key spent); no bounce/delivery webhooks, so "accepted" is not "delivered"; display status "Sent" means accepted by provider.

## Phase 6 (payments) lessons
- Migration 3 added `payments.idempotency_key` + unique (invoice, key) and a new `record_payment` signature; a replay returns the original payment (checked under the invoice row lock). Without it a double-click would record twice (invariant: no duplicate charge on retry).
- No payment reversal/void exists (not in plan): a mistaken payment can't be removed from the UI; list in KNOWN_LIMITATIONS. Invoices with payments can't be cancelled.
- `supabase gen types --local` fails on CLI 2.98 ("not running"); drop `--local` (local is the default). `db:types` updated.

## Phase 7 (dashboard) lessons
- Metrics come from SQL `dashboard_metrics(p_from, p_to)` (SECURITY INVOKER so RLS scopes it; sums exact in bigint). Invoiced = issued invoices by issue_date; Received = payments by payment_date; Outstanding/Overdue = current balances as of NZ today, NOT period-bound (labelled so in the UI).
- Periods: NZ financial year 1 Apr-31 Mar (default), last FY, this month, last 12 calendar months (ends last day of this month), all time. Pure `resolvePeriod` in `src/features/dashboard/period.ts`.
- "Welcome, {business}" heading is asserted by auth E2E tests; keep it.

## Phase 8 (quality + docs)
- Added security headers (tested), README + 7 docs, CLAUDE.md section 0, memory entry. `npm audit --omit=dev`: 0 vulnerabilities.
- Build succeeds with placeholder Supabase values and no secret/email keys; fails fast with a clear message if Supabase URL/key are absent.
- CSP is static (no nonces, `unsafe-inline` scripts); a nonce CSP is the stronger follow-up.
