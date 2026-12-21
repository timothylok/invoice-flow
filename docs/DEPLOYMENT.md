# Deployment (not done; needs the owner)

Nothing here has been run. Each step touches an external account and needs the owner's approval.

1. **Supabase (cloud):** create a project; run the migrations (`supabase link` + `supabase db push`) — review them first. Turn on email confirmation and set the Site URL and redirect URLs. Create the `business-logos` bucket policies via the migrations.
2. **Resend:** verify a sending domain; create an API key. Without a verified domain Resend only delivers to the account owner.
3. **Vercel:** import the repo; set the env vars from the README (`NEXT_PUBLIC_*`, `SUPABASE_SECRET_KEY` only if tests run there, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `EMAIL_PROVIDER=resend`, `NEXT_PUBLIC_APP_URL`). Node runtime (default). The PDF font is traced via `outputFileTracingIncludes`.
4. **Check after deploy:** register, issue an invoice, download the PDF (macrons render), send to yourself, record a payment.

Build facts: `npm run build` succeeds with placeholder Supabase values and no secret/email keys (verified); it fails fast with a clear error if the Supabase URL/key are missing entirely.

Before going commercial: confirm Vercel's plan terms for commercial use (Hobby terms not verified), Resend limits (free tier ~3,000/month, 100/day at time of research), and see KNOWN_LIMITATIONS.
