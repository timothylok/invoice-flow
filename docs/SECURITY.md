# Security

## Controls
- **Isolation:** RLS on every table; user-scoped Supabase client on every request; the Supabase secret key runs in exactly one request path, the Resend webhook (`createAdminClient`, used only to call `record_email_delivery_event`, which only the service role can execute); everything with a user session uses the RLS-scoped client. Tests prove user B gets 404/empty on every route and function.
- **Auth:** Supabase Auth; `proxy.ts` is default-deny; identity from verified claims; Bearer tokens verified with `auth.getUser`. Open-redirect-safe `next` handling.
- **Integrity:** totals/numbers/status/payments only via SQL functions; issued invoices frozen; client-sent totals ignored; unique + check constraints.
- **Idempotency:** send and payment keys; 20 sends/business/hour.
- **Input:** Zod at every boundary; SQL via the client library (no string SQL; search input escaped); ids validated as UUIDs.
- **Webhook:** `POST /api/v1/webhooks/resend` accepts nothing without a valid Svix signature (HMAC-SHA256, constant-time compare, 5-minute window, 64 KB cap); unconfigured = 503; the provider event id is unique so replays store nothing; events for messages we did not send are dropped; only provider codes are stored (bounce type, failure reason, suppression type); free-text messages are never stored. Delivery rows are readable only by the owning business and writable by no user.
- **Email:** fixed From address, business email as Reply-To; header-injection characters stripped; HTML body escaped; no bank details in the body; provider errors sanitised before storing.
- **Files:** logos checked by magic bytes, SVG refused, private bucket, size limit. PDFs rendered on demand, never stored.
- **Headers:** nosniff, frame deny, referrer policy, permissions policy, HSTS, and an enforcing static CSP (tested; CSP checked live with Turnstile, signup and password-reset links).
- **Platform (Vercel/Supabase, set 2026-12-23, not in code):** Vercel firewall rule denies `/.env*`, `/.git*`, `/wp-*`; deployment protection on previews and `*.vercel.app` URLs; Supabase auth per-IP limits lowered (token verifications 15, sign-ups/recovery 10 per 5 min); the old pearl.vercel.app URL removed. Email: Resend key is sending-only, kept out of git.
- **Secrets:** only `.env.example` is tracked; `npm audit --omit=dev` reported 0 vulnerabilities on 2026-12-21; logs avoid passwords, keys and bank numbers.

## Not done
- Content-Security-Policy is static (next.config.ts): host allowlist for Supabase and Cloudflare Turnstile, frame-ancestors none, object-src none; script-src keeps 'unsafe-inline' because nonces would force dynamic rendering. Anything new loaded from another origin must be added there.
- Login, register and forgot-password use Cloudflare Turnstile when `NEXT_PUBLIC_TURNSTILE_SITE_KEY` is set (Supabase verifies the token once CAPTCHA is enabled in its dashboard). No app-level lockout beyond that and Supabase's own per-IP limits. Turn the Supabase setting on only after the site key is deployed, or logins fail.
- No audit log, MFA, or account deletion/export flow.
- Not penetration-tested; not reviewed by an independent person.
