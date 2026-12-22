# Deployment

Done 2026-12-22/23: all steps (Supabase cloud `invoice-flow`, Vercel project `invoice-flow` on https://invoice.timlok.si, Turnstile site key set and CAPTCHA enabled in Supabase, Resend domain timlok.si verified, Supabase custom SMTP on). Verified live 2026-12-23: signup confirmation, password reset, and an invoice email with the PDF all arrived. Each step touches an external account and needs the owner's approval.

Live setup notes: pushing to `main` auto-deploys to production. Production env has `EMAIL_PROVIDER=resend`, `RESEND_API_KEY` (sending-only key), `RESEND_FROM_EMAIL=invoices@timlok.si`; Preview deliberately has no email vars, so previews send nothing. Env changes need a redeploy (`vercel redeploy <url> --target production`). Deployment protection is `all_except_custom_domains` (previews and `*.vercel.app` URLs need Vercel login). Firewall rule "Block scanner paths" denies `/.env*`, `/.git*`, `/wp-*`. Supabase auth rate limits: token verifications 15 and sign-ups/recovery 10 per 5 min per IP; emails 30/hour after SMTP.

1. **Supabase (cloud):** create a project; run the migrations (`supabase link` + `supabase db push`) — review them first. Turn on email confirmation and set the Site URL and redirect URLs. Create the `business-logos` bucket policies via the migrations.
2. **Resend:** verify a sending domain (DNS-only records in Cloudflare: two CNAMEs and a DKIM TXT; skip the optional receiving MX if the domain already has mail routing); create a sending-only API key. `RESEND_FROM_EMAIL` is a bare address (see README). For Supabase auth emails use custom SMTP: `smtp.resend.com`, port 465, user `resend`, password = the API key, sender on the verified domain. Without a verified domain Resend only delivers to the account owner.
3. **Vercel:** import the repo; set the env vars from the README (`NEXT_PUBLIC_*`, `SUPABASE_SECRET_KEY` only if tests run there, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `EMAIL_PROVIDER=resend`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`). Node runtime (default). The PDF font is traced via `outputFileTracingIncludes`.
4. **Check after deploy:** register, issue an invoice, download the PDF (macrons render), send to yourself, record a payment.

Build facts: `npm run build` succeeds with placeholder Supabase values and no secret/email keys (verified); it fails fast with a clear error if the Supabase URL/key are missing entirely.

Before going commercial: confirm Vercel's plan terms for commercial use (Hobby terms not verified), Resend limits (free tier ~3,000/month, 100/day at time of research), and see KNOWN_LIMITATIONS.
