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
- Next: Tim to try quotes on the dev server; client online acceptance, deposits/progress invoices not built.
