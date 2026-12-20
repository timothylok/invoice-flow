# NOTES

## Current goal
Build the InvoiceFlow MVP per the approved plan:
`C:\Users\timlo\.claude\plans\glowing-hugging-pony-of-bfab9f6d-9c06-4d46-a5b6-3e33db0d275f.md`

## Progress
- [x] Phase 1 Foundation: Next 16.5.3 + Tailwind 4 + shadcn (base-nova, Base UI), Vitest 5, Playwright 1.66, app shell, `npm run verify`.
- [ ] Phase 2 DB + auth (needs Docker Desktop running for `supabase start`)
- [ ] Phase 3 Business, customers, items
- [ ] Phase 4 Invoicing engine
- [ ] Phase 5 PDF + email
- [ ] Phase 6 Payments
- [ ] Phase 7 Dashboard
- [ ] Phase 8 Quality + docs

## Decisions
- 2026-12-21: rules.md merged into CLAUDE.md and deleted. CLAUDE.md is the single rules source.
- 2026-12-21: Stack, schema design, rounding/GST rules, status model — see the plan file (items 1–15).
- Scaffolded in scratchpad then copied in, because create-next-app refuses a non-empty folder.
- Kept Next 16 defaults `cacheComponents` + `partialPrefetching`. Consequence: any component that reads cookies/session must sit inside `<Suspense>` (see node_modules/next/dist/docs/app/guides/authentication-with-cache-components.md).
- shadcn default button/input heights raised to 40px (44px `lg`) for touch targets.
- `typecheck` runs `next typegen` first because `LayoutProps`/`PageProps` are generated globals.
- Vite's native `resolve.tsconfigPaths` used instead of the vite-tsconfig-paths plugin.
- shadcn 4 depends on the `cn` package (github.com/shadcn-ui/cn) — checked, legitimate.

## Failed approaches
- `npm i -D vitest@5` with `@types/node@20` → ERESOLVE (vitest 5 peers `@types/node ^22`). Fixed by `@types/node@^22`.

## Blockers
- None. Docker Desktop 4.103 installed by Claude at D:\Docker (WSL data root D:\DockerData; Tim asked for D drive). Start it before `supabase start` (CLI at D:\Docker\resources\bin). Note: Docker's WSL VM disk may still live under the D: data root only if the installer honoured it; verify if C: fills.

## Next steps
- Phase 2: migrations in supabase/migrations, auth pages, proxy.ts, tests.
- Local Supabase config is supabase/config.jsonc (CLI now uses JSONC, not config.toml). Started with `npx supabase start -x vector,logflare,imgproxy,edge-runtime`; realtime disabled. Experimental faster stack NOT enabled (CLI suggests it; ask Tim first).
