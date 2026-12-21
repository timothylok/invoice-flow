# Known limitations

## Compliance / tax (not verified: do not claim compliance)
- GST is simple: exclusive pricing, 15% default rate from settings, applied to every line, half-up rounding, only for GST-registered businesses. No per-item taxable flag, zero-rating, or tax-inclusive entry.
- Invoice layout follows IRD's "taxable supply information" idea, and the app prompts for a customer identifier when a total exceeds $1,000 (compared against the GST-inclusive total, an unconfirmed reading). It never blocks issuing. GST number format is checked but not the IRD checksum.
- Unverified: whether gap-free numbering is required, and record-retention periods. Numbers are gap-free for issued invoices; cancelled invoices keep their number.
- No credit notes: correct a mistake by cancelling (only allowed with no payments) and re-issuing.

## Product
- **No payment reversal.** A wrongly recorded payment can't be removed, and an invoice with payments can't be cancelled.
- Single user per business; no staff roles, no multi-currency conversion, no recurring invoices, quotes, reminders, or online card payments.
- Customer picker and item picker show up to 100 entries.
- Display status "Sent" means the email service accepted the message, not that it was delivered. No bounce/delivery webhooks.
- A crash between recording a send and recording its outcome leaves it "In progress"; the user sends again with a new key.
- Logos in WebP upload fine but are omitted from PDFs (react-pdf supports PNG/JPEG only).
- PDF font (Geist) has one weight, so no bold.
- Logo upload is web-only (no REST endpoint).

## Operations
- Not deployed; cloud setup, domain, email verification and backups are the owner's to do. Vercel Hobby commercial-use terms unverified.
- Mock email mode pretends to send; never set `EMAIL_PROVIDER=mock` in production.
- No CSP, no login rate limiting beyond Supabase's, no monitoring or error reporting.
- Docker's WSL disk location on the dev machine was not confirmed to be on D:.
