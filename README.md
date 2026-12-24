# InvoiceFlow (working title)

Mobile-first invoicing for New Zealand sole traders: customers, items, invoices with GST, PDF, email, payments and a dashboard. The web app is Next.js; the backend (REST API + Postgres) is built to be reused by a future Expo app.

**Status:** MVP built, tested, and deployed at https://invoice.timlok.si (Vercel + Supabase cloud). Invoice email (Resend, domain timlok.si) and Supabase auth email (custom SMTP) are live and verified. See [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md) before relying on it.

## Stack
Next.js 16 (App Router) · React 19 · TypeScript · Tailwind 4 · shadcn/ui (Base UI) · Supabase (Postgres, Auth, Storage) · Zod 4 · `@react-pdf/renderer` · Resend (REST) · Vitest · Playwright · npm.

## Setup
Prerequisites: Node 22+, Docker Desktop (for the local Supabase stack).

```bash
npm install
npx supabase start -x vector,logflare,imgproxy,edge-runtime   # local Postgres/Auth/Storage + Mailpit
npx supabase status -o env                                    # copy the URL and keys
cp .env.example .env.local                                    # then fill in the local values
npm run dev                                                   # http://localhost:3000
```

`npx supabase db reset` re-applies all migrations to the local database.

## Environment variables
| Name | Required | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | yes | Supabase API URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | yes | `sb_publishable_…` key; safe for browsers, RLS still applies |
| `SUPABASE_SECRET_KEY` | tests; production webhook | Seeds test users. In production it is used by exactly one route, the Resend webhook (`/api/v1/webhooks/resend`), to call one service-role-only function. Never `NEXT_PUBLIC_` |
| `NEXT_PUBLIC_APP_URL` | yes | Public base URL (auth redirects) |
| `EMAIL_PROVIDER` | no | `resend`, `mock` or `disabled`. Default: `resend` if `RESEND_API_KEY` is set, else `disabled` |
| `RESEND_API_KEY` | for real email | Resend API key |
| `RESEND_FROM_EMAIL` | for real email | Bare sender address on a domain verified in Resend, e.g. `invoices@example.com`. No display name: the business name is added automatically, and `Name <address>` here makes Resend reject the message (422) |
| `RESEND_WEBHOOK_SECRET` | for delivery status | Resend webhook signing secret (`whsec_…`). Without it, or without `SUPABASE_SECRET_KEY`, the webhook returns 503 and invoices just show "Accepted by email service" |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | production | Cloudflare Turnstile site key for the auth forms; leave empty locally. Enable CAPTCHA in Supabase (Authentication > Attack Protection) only after this is deployed |

Only `.env.example` is tracked. `.env.local` is git-ignored.

## Commands
| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Run, build, serve |
| `npm run lint` / `typecheck` | ESLint / `next typegen` + `tsc` |
| `npm test` | Unit tests (no database needed) |
| `npm run test:integration` | Integration tests against local Supabase |
| `npm run test:e2e` | Playwright at 320, 390 and 1280 px (builds the app, uses `EMAIL_PROVIDER=mock`) |
| `npm run verify` | lint + typecheck + unit + build |
| `npm run db:types` | Regenerate `src/types/database.ts` after a migration |
| `npm run db:reset` | Re-apply migrations to the local DB |

## Layout
```
src/app/(app)/      signed-in pages (dashboard, invoices, customers, items, settings)
src/app/(auth)/     login, register, forgot/reset password
src/app/api/v1/     REST API (cookie or Bearer auth)
src/features/       pure domain logic (invoice maths, status, view model, dashboard periods, credit notes)
src/services/       data access shared by the API and server actions
src/lib/            money, validation, email, pdf, supabase, api helpers
supabase/migrations schema, RLS, RPCs
tests/              unit, integration, e2e
docs/               architecture, database, API, deployment, security, roadmap, limitations
```

## Docs
[Architecture](docs/ARCHITECTURE.md) · [Database](docs/DATABASE.md) · [API](docs/API.md) · [Deployment](docs/DEPLOYMENT.md) · [Security](docs/SECURITY.md) · [Mobile roadmap](docs/MOBILE_ROADMAP.md) · [Known limitations](docs/KNOWN_LIMITATIONS.md)
