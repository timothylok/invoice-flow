# Known limitations

## Compliance / tax (not verified: do not claim compliance)
- GST is simple: exclusive pricing, 15% default rate from settings, applied to every line, half-up rounding, only for GST-registered businesses. No per-item taxable flag, zero-rating, or tax-inclusive entry.
- Invoice layout follows IRD's "taxable supply information" idea, and the app prompts for a customer identifier when a total exceeds $1,000 (compared against the GST-inclusive total, an unconfirmed reading). It never blocks issuing. GST number format is checked but not the IRD checksum.
- Unverified: whether gap-free numbering is required, and record-retention periods. Numbers are gap-free for issued invoices; cancelled invoices keep their number.
- No credit notes: correct a mistake by cancelling (only allowed with no payments) and re-issuing.

## Product
- **Payment reversal marks, never deletes.** A wrongly recorded payment is reversed (kept in the history, struck through, optional reason) and stops counting as received, in its original period; there is no partial reversal, no refund tracking and no un-reverse (record the payment again). An invoice with live payments still can't be cancelled: reverse them first.
- Single user per business; no staff roles, no multi-currency conversion, no recurring invoices, reminders, or online card payments.
- Customer picker and item picker show up to 100 entries.
- Display status "Sent" means the email service accepted the message, not that it was delivered. Delivery, bounce, spam-complaint, failed and suppressed status appears in the email history only once the Resend webhook is configured (see DEPLOYMENT); events for messages the app did not send are dropped, and the shown state follows severity (worst outcome wins), not arrival order.
- A crash between recording a send and recording its outcome leaves it "In progress"; the user sends again with a new key.
- Logos in WebP upload fine but are omitted from PDFs (react-pdf supports PNG/JPEG only).
- Logo upload is web-only (no REST endpoint).
- Quotes: the tradie marks accepted/declined; clients can't accept online. Quote/estimate wording on the PDF ("fixed price" / "not a fixed price") is plain-language, not legal advice. No deposits or progress invoicing; converting copies the whole quote into one draft invoice. A finalised quote can't be edited: copy it to a new one. Quote numbers are gap-free per business but deleted drafts never had one.

## Operations
- Deployed (Vercel + Supabase cloud, https://invoice.timlok.si). Email is live (Resend for invoices, custom SMTP for Supabase auth). Still open: backups, Vercel Hobby commercial-use terms (unverified), and Preview deployments have no email configured on purpose. Sign-ups are open (Turnstile plus per-IP limits are the only gate).
- Mock email mode pretends to send; never set `EMAIL_PROVIDER=mock` in production.
- Static CSP only (script-src keeps 'unsafe-inline' for Next inline scripts; no nonces), no account lockout (bot protection is Turnstile + Supabase's per-IP limits), no monitoring or error reporting. With no Turnstile site key the forms have no CAPTCHA (local dev and tests).
- Docker's WSL disk location on the dev machine was not confirmed to be on D:.
