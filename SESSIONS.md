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
