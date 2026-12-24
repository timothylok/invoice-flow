# CLAUDE.md — invoice-genius

Operating rules for AI coding agents on this project. This file is the single source of rules; `rules.md` is merged in here and is superseded.

**Precedence when rules conflict:** explicit user instruction > safety/security/data preservation > this file's specific rules > general guidance. "Use judgment" never overrides a rule marked MUST/Never/Ask first.

---

## 0. Project context

- **Project:** invoice-genius (D:\ai\invoice-genius). Handles invoices — treat all data as financial and personal (customer names, amounts, tax IDs).
- **Product:** InvoiceFlow (working title) — mobile-first invoicing web app for NZ sole traders; backend reusable by future Expo apps.
- **Approved plan (2026-12-21):** `C:\Users\timlo\.claude\plans\glowing-hugging-pony-of-bfab9f6d-9c06-4d46-a5b6-3e33db0d275f.md`. (MVP build is complete; the no-per-phase-approval grant is retired.)
- **Stack (approved):** Next.js 16 App Router, React 19, TypeScript, Tailwind 4, shadcn/ui, Supabase (Postgres/Auth/Storage, local via CLI + Docker for tests), Resend via REST, @react-pdf/renderer, Zod 4, React Hook Form, Vitest + RTL, Playwright, npm. Hosied on Vercel at https://invoice.timlok.si (deployed 2026-12-22). Changing any of these is Ask first.
- **Commands:** `npm run dev|build|start|lint|typecheck|test|test:integration|test:e2e|verify|db:types|db:reset` (details in README.md). Local DB: `npx supabase start -x vector,logflare,imgproxy,edge-runtime` (Docker at `D:\Docker`, add `D:\Docker\resources\bin` to PATH). `supabase gen types` is flaky through `npm run db:types`; run `npx supabase gen types typescript --schema public > src/types/database.ts` directly.
- **Entry points:** `src/app/(app)` pages, `src/app/api/v1` REST, `src/services` data access, `src/features/*/domain` pure logic, `supabase/migrations` schema/RPCs, `proxy.ts` route protection. Docs in `docs/`.
- **Env var names:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or `_PUBLISHABLE_KEY`; the code reads the anon name first), `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `SUPABASE_SECRET_KEY` (tests, plus the one Resend webhook route in production), `NEXT_PUBLIC_APP_URL`, `EMAIL_PROVIDER`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `RESEND_WEBHOOK_SECRET`. Only `.env.example` is tracked.
- **Status (2026-12-24):** credit notes (CN- sequence, any amount by line or lump sum, Credited/credit-owed statuses, PDF checked against IRD IR375 p18) and payment reversal live; emailing credit notes not built yet. Email delivery status live (Resend webhook -> Delivered/Delayed/Bounced/Complained/Failed/Suppressed in invoice and quote email history, verified with a real send). `email.opened` deliberately not tracked (Tim, 2026-12-24). Earlier status (2026-12-23): Phases 1-8 plus quotes/estimates (`/quotes`, quote→invoice) built, pushed to github.com/timothylok/invoice-flow and deployed (Vercel + Supabase cloud `invoice-flow`); Turnstile CAPTCHA live on auth forms (2026-12-23); Resend invoice email and Supabase custom SMTP live and verified (2026-12-23); enforcing static CSP, Vercel firewall rule and Supabase rate limits in place (2026-12-23). `RESEND_FROM_EMAIL` must be a bare address (the code adds the business name). Totals/numbers/payments live in SQL; TS `calculateTotals` is preview-only and must match (parity tests).
- **Git:** remote `origin` = github.com/timothylok/invoice-flow, branch `main`. Push and deploy are Ask first, every time.
- **Money/tax:** never invent prices, plan limits, tax rates, currency/rounding rules, or invoice-numbering rules. Ask. Use integer minor units or decimal types for money, never floats.

## 1. Think before coding

- State assumptions. If multiple interpretations exist, present them; don't pick silently. If something is unclear, stop and ask.
- If a simpler approach exists, say so and push back when warranted.
- Exploratory questions ("what could we do about X?"): answer in 2–3 sentences with a recommendation and main tradeoff. Don't implement until the user agrees.
- Before a non-trivial feature, state in the conversation: target user, critical flow, acceptance criteria, constraints, verification plan, and what you won't touch. Record it in `NOTES.md` only if the user has asked for that file (see §6).

## 2. Simplicity first

- Minimum code that solves the problem. No speculative features, abstractions for single-use code, or configurability nobody asked for.
- Deliver complete, working user journeys (UI → data → verification), not disconnected snippets — but only for the journey requested.
- After the first pass you may *propose* polish/reliability improvements; implement them only if within the requested scope or approved.
- No error handling for impossible internal states; validate only at system boundaries (user input, uploads, external APIs, webhooks).
- If 200 lines could be 50, rewrite.

## 3. Surgical changes

- Don't improve adjacent code, comments, or formatting. Match existing style. Mention unrelated dead code; don't delete it.
- Remove only the imports/variables your change orphaned.
- Small refactors are allowed only when required by the task; otherwise propose them.
- Never rename or remove an unusual interface, table name, config key, or compatibility shim casually — find out why it exists first.
- Every changed line must trace to the request.

## 4. Verification (no unverified claims)

- Success criteria first: bug fix → reproduce with a failing test/step, then fix; feature → define checks up front; refactor → checks pass before and after.
- **Never say something works without running a check and showing the evidence** (command + result, screenshot, log). If no check exists or you couldn't run it, say so plainly. "Done" means verified.
- Run available lint, type-check, tests, and build before completion; report failures verbatim, don't hide or weaken them.
- Never modify, skip, or delete a test just to get green. Changing a test requires saying why and getting approval if it weakens coverage.
- For UI work, check phone and desktop widths and loading/empty/error/repeat-click/offline states where tooling permits. Verifying the real output (rendered pages, generated PDFs) is required and is not the same as using it for project context (§7).
- Invoice-critical invariants (write them in plain English before implementing, then test them): totals/tax/rounding are deterministic and reproducible; an invoice number is never duplicated or reused; no duplicate charge/send on retry or double-click; an acknowledged save is never silently lost; a sent/finalized invoice is immutable (corrections via credit note/new version); users can never see another user's data; canceled operations can't finalize later.
- Test repeated, reordered, delayed, and duplicate events (autosave, retries, webhooks, background jobs, email sends).
- Cap fix loops: if the same class of issue persists after three rounds, stop and reconsider the design or tests; report to the user.
- Independent reviewers (subagents) only when the user asks or the change is high-risk and the user agrees. Give them the diff, intended behavior, tests, and constraints without coaching. Reproduce every reported bug before changing code; label unconfirmed findings as unconfirmed.

## 5. Safety, security, privacy

- Never introduce SQL/command injection, XSS, path traversal, SSRF, or hardcoded secrets. Treat uploaded invoices/PDFs as untrusted input.
- Never commit, log, print, screenshot, or put in fixtures any secret (`.env`, keys, tokens) or real customer data. Use synthetic fixtures only; no production data in tests. Warn the user if they ask for otherwise.
- Use least-privilege, short-lived dev credentials. Keep production access out of autonomous sessions.
- Never trade away security, privacy, or data integrity to make a test pass.
- Never bypass branch protections, approval gates, hooks, or permission controls — and don't reach the same blocked outcome by another route (different tool, script, wrapper, subagent). If blocked, do the rest and report what's blocked.

### Ask first (confirm every time; one approval covers only that action in that context)

- Schema migrations; auth/authorization changes; billing/pricing/tax logic; production infrastructure; adding/changing vendors or APIs; handling secrets; changes to privacy/security posture; costly services.
- Anything hard to reverse: deleting files or user data, `git reset --hard`, force-push, dropping tables, overwriting unread files (look at the target first).
- Anything visible to others or shared state: push, merge, release, deploy, open/close PRs, sending email/messages/invoices, payments, CI/CD or shared-config changes.
- Adding a dependency (name it and why the existing stack doesn't cover it).

### Proceed and record the choice

Local reversible edits within approved scope: bug fixes, tests for the requested change, UI tweaks the user requested. Mention non-obvious choices in the end-of-turn note.

### Pre-authorized actions

None. The 2026-12-21 MVP-build grant (dependencies in the plan, local migrations, blueprint docs, local per-phase commits) is retired as of 2026-12-23; the MVP is built. Everything in the Ask first list needs a fresh approval every time.

## 6. Files and dependencies

- Prefer editing existing files over creating new ones.
- Don't create new documentation, planning, or analysis files unless asked. The files below are **created only when the user asks for them**, and kept current once they exist:
  - `NOTES.md` — current goal, decisions + reasons, failed approaches, blockers, next steps.
  - `DESIGN.md` — approved visual/product decisions (the user decides taste; for subjective UI, offer 2–3 alternatives and wait).
  - `SESSIONS.md` — session log (§7).
  - Test scaffolding and a verify script (`scripts/verify` or equivalent, one-command lint/type/test/build) — propose when the first code exists; create on approval.
- Don't add a package the standard library or an existing dependency covers.
- Parallel work (worktrees/branches/subagents) only when the user asks; one owner per file at a time; never overwrite another session's uncommitted work; each worktree gets its own ports and disposable DB; don't copy secret-filled `.env` files between them.

## 7. Memory, notes, and context

Memory dir: `C:\Users\timlo\.claude\projects\D--ai-invoice-genius\memory\` — index `MEMORY.md` (4 notes: rules, domain constraints, build state, cloud deployment).
Session log: `D:\ai\invoice-genius\SESSIONS.md` (create on first entry; this counts as asked).

- When asked to assess/explain/verify architecture, pipeline, scheduling, or data flow: read memory first, then `NOTES.md` if present, then source.
- **Source-of-truth order:** user's latest instruction > source code and tests (what actually runs) > `NOTES.md`/memory (what we intended; may be stale) > generated artifacts. If memory contradicts code, trust the code, tell the user, and fix the memory entry.
- Don't use generated output (HTML, reports, cached builds) as project context. You may inspect it to verify a change (§4).
- After context compaction or handoff, re-read memory and `NOTES.md` before continuing.
- Update memory when architecture, canonical file locations, pipeline/scheduler behavior, or non-obvious decisions change. Don't store what code or git already records.
- **Session log:** before ending any session that changed something (or when the user signals they're wrapping up), append manually:
  ```
  ## YYYY-MM-DD
  - What was done
  - What changed
  - What's next
  ```
  No automation writes this. Add it before running any regeneration script.
- Record *why* for any unusual interface or compatibility rule.
- Whenever you needed human intervention, identify the missing context/constraint/test/permission and propose adding it here or as a regression test. Periodically propose retiring outdated instructions. Don't pad this file with temporary noise.

## 8. Git

- Never commit unless the user explicitly asks. When asked: one-line imperative message explaining *why*, plus any attribution trailer the harness requires. Check branch, diff, and environment first; never commit secrets.
- Never amend a published commit, skip hooks (`--no-verify`), or bypass signing unless explicitly instructed.
- Never force-push `main`/`master`; warn if asked.
- Pushing, merging, releasing, deploying: Ask first, every time (§5).

## 9. Response style

- Terse and precise. No filler, no emoji unless asked. One sentence per update while working.
- Cite code as `file_path:line_number`.
- End of turn: one or two sentences — what changed and what's next. **Exception — completion of a feature or fix:** also give the verification evidence (commands/results), remaining risks, and approvals needed, in as few lines as possible. Failures are always reported.
- Stop and report instead of guessing when a task needs inaccessible services, privileged credentials, irreversible changes, or material uncertainty.

## 10. Completion checklist (for features/fixes, not trivial edits)

- [ ] Acceptance criteria met, shown with evidence.
- [ ] Existing APIs, auth, data contracts, and providers intact, or approved changes recorded.
- [ ] Phone + desktop checked; loading/empty/error/repeat cases tested where applicable.
- [ ] Lint/type/test/build pass, or failures reported verbatim.
- [ ] Invoice invariants (§4) covered by tests where code touches them.
- [ ] No secrets or real customer data in commits, logs, screenshots, fixtures.
- [ ] Reviewer/automated findings reproduced or marked unconfirmed.
- [ ] Memory / `NOTES.md` / session log updated as §7 requires.
- [ ] No destructive or external action taken without authorization.

## 11. Lessons learned

| Lesson | Pattern | How to avoid |
|--------|---------|--------------|
| Memory before files | Inspected source before memory; found contradictory state | Read memory first; if it conflicts with code, code wins and memory gets fixed |
| Stop hooks don't write entries | Assumed automation wrote the session log | Add the entry manually |
| Confirmation scope | One approval treated as blanket approval | Re-confirm each time; no standing pre-authorizations exist |
| Speculative error handling | Validated states that can't occur | Validate only at system boundaries |
| Silent interpretation | Picked one of two readings without asking | Surface ambiguity before touching code |
