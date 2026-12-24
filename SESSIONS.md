# SESSIONS

## 2026-12-21
- Reviewed CLAUDE.md, merged rules.md into it, resolved conflicts and loopholes.
- Deleted rules.md; created NOTES.md, SESSIONS.md, and project memory files.
- Next: define the app's user journey and choose a stack.
- Later: InvoiceFlow plan approved (all 8 phases, local Supabase via Docker, GST-excl half-up rounding, git per phase).
- Phase 1 done and committed (9e5f757): Next 16 scaffold, shadcn, Vitest/Playwright, app shell; `npm run verify` green.
- Next: Phase 2 — blocked until Docker Desktop is installed and running.
- Docker Desktop installed to D:\Docker; local Supabase running; Phase 2 committed (f5399b1): schema, RLS, RPCs, auth, 59 integration + 30 E2E tests.
- Turned off Next cacheComponents (hidden-page DOM broke labels/sign-out). Phase 3 done: settings, logo, customers, items, REST API; fixed form-reset data loss, GST checkbox desync, mobile overflow.
- Next: Phase 4 invoicing engine.
- Phase 4 done: invoice engine migration (recalc/save_draft/issue), BigInt totals + status domain code with SQL parity tests, /api/v1/invoices routes, create/edit/list/detail UI. 108 unit, 102 integration, 66 E2E pass.
- Next: Phase 5 PDF + email.

## 2026-12-21 (Phase 5)
- Added PDF (view model, react-pdf template, Node route), email adapters (resend/mock/disabled), send service + API + dialog, email history.
- Verified: lint, typecheck, 119 unit, 114 integration, build, 75 E2E (3 viewports) pass. No real email sent.
- Next: Phase 6 payments, Phase 7 dashboard, Phase 8 docs/quality.

## 2026-12-21 (Phase 6)
- Added payments: idempotency migration, service, API (GET/POST), record-payment dialog, payment history.
- Verified: lint, typecheck, 119 unit, 121 integration, 78 E2E pass.
- Next: Phase 7 dashboard, Phase 8 docs/quality.

## 2026-12-21 (Phase 7)
- Added dashboard: metrics RPC migration, period logic, API (GET /api/v1/dashboard), page with period selector, key figures, recent invoices.
- Verified: lint, typecheck, 124 unit, 125 integration, 84 E2E pass.
- Next: Phase 8 quality + docs.

## 2026-12-21 (Phase 8)
- Security headers + tests, docs (README, docs/*), CLAUDE.md section 0, memory.
- Verified: verify (lint, typecheck, 124 unit, build), 125 integration, 90 E2E pass.
- Next: Tim decides on cloud accounts / deploy / push. Nothing external has been done.

## 2026-12-22
- Added Timeburner Bold (freeware, from Tim's zip) as PDF bold weight for fixed labels/amounts only; it lacks macron glyphs so user-entered names stay Geist.
- Verified: verify (124 unit, build) + api-send integration pass; rendered PDF checked. Dev server on :3100 (3000 was taken by another process).
- Added quotes/estimates (Tim approved design): migration 20261222000001_quotes (quotes, quote_items, quote_email_events, RPCs, shared email limit), /quotes UI (shared editor/PDF/send dialog), /api/v1/quotes routes, settings for quote prefix + validity (14 days), accepted quote -> draft invoice (idempotent). Fixed outline link buttons losing their border (buttonVariants now merges classes).
- Verified: verify (131 unit, build), 155 integration, 99 E2E (3 widths); PDF + 320px screens checked.
- Later same day (Tim approved each step): switched PDF font to Google Sans Flex (keeps macrons); stayed on Supabase (Neon + Clerk assessed, not adopted); `SUPABASE_ANON_KEY` accepted by `src/lib/supabase/env.ts`; Playwright pinned to local Supabase.
- Cloud: pushed to github.com/timothylok/invoice-flow (merged the remote's LICENSE commit). Linked + applied the 5 migrations to Supabase project invoice-flow (ref mtpxxhiktffiyzfxhgfr, Tokyo). `.env` = cloud, `.env.test.local` = local Docker (tests only). Vercel project invoice-flow linked to the repo, region hnd1, 4 env vars, first prod deploy live at invoice-flow-pearl.vercel.app.
- Verified: read-only checks (tables exist, anon denied, site 200, protected routes redirect/401); Tim signed up on the live site and the confirmation email link opened the Vercel URL; 1 profile + 1 business created. Full test suites NOT re-run after the env switch (only api-auth integration).
- Next: custom SMTP (Resend) before other users; EMAIL_PROVIDER=resend + Resend key; login rate limiting/CAPTCHA; confirm Vercel Hobby terms; end-to-end journey on the live site (Tim). Client online acceptance, deposits/progress invoices not built.

## 2026-12-23
- Custom domain https://invoice.timlok.si (Cloudflare DNS to Vercel; Supabase Site URL and redirect updated by Tim; NEXT_PUBLIC_APP_URL set). Forgot-password and signup confirmation links verified by Tim.
- Added optional Cloudflare Turnstile to login, register and forgot-password (`src/lib/auth/captcha.ts`, `src/components/auth/turnstile.tsx`, 4 unit tests). Committed 63c447c, pushed, deployed. Site key set in Vercel (production + preview), then Tim enabled CAPTCHA in Supabase.
- Verified: verify (135 unit, build), 155 integration, 30 auth E2E with captcha off; local browser flow with Cloudflare test keys; live: Supabase rejects token-less sign-in (captcha_failed), and Tim's HAR shows a 730-char token on the real login POST that redirected to /dashboard. Not tested: failure path when the Cloudflare script is blocked; full E2E suite not re-run after the captcha change.
- Next: Resend setup is the first job (steps in NOTES.md > Next steps); then confirm Vercel Hobby commercial terms; live journey test (settings, customer, estimate, invoice, PDF); Tim deletes the HAR in Downloads and the stray .env.bak.
- Also 2026-12-23: docs brought in line with the live deployment (0bbe758); CLAUDE.md pre-authorized section retired at Tim's request.
- Also 2026-12-23 (hardening, Tim asked): Vercel firewall rule "Block scanner paths" published (deny /.env, /.git, /wp-*; live-tested 403). Enforcing static CSP added in `next.config.ts`. Read-only audit found no attack signs, no secrets in git or Vercel env, RLS on all 11 tables, `npm audit` clean. Verified: lint, typecheck, build, 135 unit, 99 E2E (3 widths), Turnstile issued a token under the CSP with Cloudflare's test key. Not tested: email-link flows with the CSP; integration suite not re-run.
- Next: Supabase dashboard (sign-up/email rate limits, optionally sign-ups off), preview deployment protection, nonce CSP if wanted; check the live login with the real Turnstile key.
- Also 2026-12-23 (Resend, Tim asked): Resend domain timlok.si added (Tokyo, tracking off); 3 DNS-only records added in Cloudflare (CNAME rsend, CNAME send, TXT resend._domainkey), no MX/receiving so Cloudflare Email Routing is untouched. Supabase custom SMTP saved (smtp.resend.com:465, user resend, sender no-reply@timlok.si; Tim pasted the key). Vercel Production env: EMAIL_PROVIDER=resend, RESEND_API_KEY, RESEND_FROM_EMAIL; redeployed twice. Supabase rate limits lowered (token verifications 15, sign-ups/recovery 10 per 5 min per IP); old invoice-flow-pearl.vercel.app domain and alias removed.
- Lesson: RESEND_FROM_EMAIL must be a bare address; the code wraps it as "Business name <address>". A display name in it gave Resend 422 (nested From) on the first live send. Fixed, redeployed, INV-000001 then sent and showed "Accepted by email service" with Resend 200. Failed attempts stay in Email history ("Not sent ... HTTP 422").
- Verified by Tim: invoice email with PDF received, signup confirmation and password reset both worked (so the CSP does not break /auth/callback or /reset-password). Tim chose to keep sign-ups open; .env.bak deleted (it was a pre-key copy of .env). Docs updated (README, DEPLOYMENT, SECURITY, KNOWN_LIMITATIONS, NOTES, CLAUDE.md status) and memory notes refreshed.
- HANDOFF: live and healthy at https://invoice.timlok.si (production deploy of 665267e plus env redeploys; Vercel MCP cannot see the project, use the vercel CLI with --scope timothyloks-projects). Uncommitted: .env.example comment, SESSIONS.md and the doc edits above; pushing to main auto-deploys. Open: Vercel Hobby commercial terms; live journey test (customer, estimate, invoice, PDF); optional nonce CSP; Supabase emails/hour (30) review; Tim deletes the HAR in Downloads. Ask first for every push, deploy and cloud change.
- Built email delivery status (Resend webhook -> email_delivery_events; invoice/quote email history shows Delivered/Delayed/Bounced/Complained; severity beats arrival order). Local: lint, typecheck, 148 unit, 164 integration, 99 e2e pass. Cloud migration 20261223000001 applied 2026-12-23 (Tim approved); anon denied on table and function. Now LIVE (commit 36a4634, deployed 2026-12-23): Resend webhook created (4 events), RESEND_WEBHOOK_SECRET + SUPABASE_SECRET_KEY added to Vercel Production by Tim. Verified live: unsigned POST -> 401; a real quote send (QU-000001) produced email.delivered, answered 200 {result: recorded}. Next: confirm the Delivered line in the app UI; a bounce has not been exercised live.
## 2026-12-24
- Confirmed in the live UI: quote QU-000001 shows "Accepted by email service" then "Delivered".
- Decisions: email.opened not tracked (Tim: skip). Gap noted: email.failed/email.suppressed untracked.
- Docs/memory refreshed (CLAUDE.md env line + status, memory notes). Next: pick the next feature (Tim said continue building).
- Built payment reversal (Tim approved the design: mark as reversed, reason optional, reversed payment counts as never received): migration 20261224000001 (payments.reversed_at/reversal_reason, reverse_payment, dashboard received excludes reversed), POST /invoices/:id/payments/:paymentId/reverse, Reverse button + struck-through history. Local: lint, typecheck, 148 unit, 173 integration (9 new), 102 e2e pass. Cloud migration applied 2026-12-24 (Tim approved) before the push; anon denied on the function.
- Next: confirm a live reversal on a real payment. Open ideas: track email.failed/suppressed, payment reminders, credit notes (needs NZ rules confirmed).
- Shipped failed/suppressed email tracking (Tim approved): migration 20261224000002 applied to cloud, Resend webhook now 6 events, provider code only stored. Checks: 149 unit, 174 integration, 102 e2e. Assumption: failed/suppressed never follow delivered (Resend docs silent).
- Credit notes agreed (Tim): any amount by line or lump sum, own CN-000001 sequence, credit owed shown when already paid. NZ rules supplied by Tim: credit note required when the charged amount changes; 'supply correction information' = supplier + GST number, customer (if needed on original), date, description of change, correction amount and its GST (third-party summary of IRD rules, not verified against IRD).
- Built credit notes stage 1 (not yet shipped; cloud migration and push await Tim's yes): migration 20261225000001 (credit_notes, credit_note_items, invoices.credited_minor, CN- sequence, issue_credit_note; record_payment capped at total - credited - paid; cancel_invoice blocked once credited; invoice_summaries statuses credit_owed/credited; dashboard invoiced net of credits by credit date), API (list/create/get/PDF), UI dialog with preview, credit-note list, invoice/PDF/email show credited and credit owed. Tim's decisions: cumulative rounding, discount applies to lump sums, new Credited status. Checks: lint, typecheck, 150 unit, 193 integration, 105 e2e (3 widths) pass; one PDF checked visually. Not done: emailing credit notes (stage 2), IRD wording check.
- Checked credit-note wording against IRD's GST guide IR375 (March 2026, p18, 'Supply correction information'). Required: seller name/trade name and GST number, date the correction was provided, details identifying the original taxable supply (e.g. invoice number), the correction incl. the GST correction. Customer details, the words 'credit note', and a fixed layout are not required; records kept 7 years. The credit note PDF already has all four required items. Rounding/partial-credit rules: IR375 says nothing, so cumulative rounding stays Tim's choice.
