# Mobile (Expo) roadmap

**Ready now:** the REST API accepts Bearer tokens; money maths, status and view-model logic are pure TypeScript in `src/lib/money` and `src/features/*/domain` with no Next/Supabase imports (movable to a shared package); the API contract is in docs/API.md.

**Steps**
1. Extract `lib/money`, `features/invoices/domain`, `features/dashboard`, and `lib/validation` into `packages/invoice-domain` (npm workspaces) and import from both apps.
2. Expo app: Supabase Auth with secure token storage, then call `/api/v1` with the access token (refresh via supabase-js).
3. Add missing endpoints: logo upload, push-token registration (if wanted).
4. Share the generated API types (OpenAPI or zod-to-types) so screens stay in sync.
5. Offline: drafts only, queued locally; issue/send/pay stay online (they need the server's numbering and idempotency).

**Watch out:** PDFs are server-rendered (download a file in the app); CORS isn't needed for native clients.
