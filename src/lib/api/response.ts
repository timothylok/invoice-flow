import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { DbError, ServiceError } from "@/services/errors";

export type ApiErrorCode =
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "validation_failed"
  | "conflict"
  | "rate_limited"
  | "bad_request"
  | "unavailable"
  | "internal";

const STATUS: Record<ApiErrorCode, number> = {
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  validation_failed: 422,
  conflict: 409,
  rate_limited: 429,
  bad_request: 400,
  unavailable: 503,
  internal: 500,
};

export type ApiSuccess<T> = { data: T; meta?: Record<string, unknown> };
export type ApiFailure = { error: { code: ApiErrorCode; message: string; details?: unknown } };

export function ok<T>(data: T, init?: { status?: number; meta?: Record<string, unknown> }) {
  const body: ApiSuccess<T> = init?.meta ? { data, meta: init.meta } : { data };
  return NextResponse.json(body, { status: init?.status ?? 200 });
}

export function fail(code: ApiErrorCode, message: string, details?: unknown) {
  const body: ApiFailure = { error: { code, message, ...(details === undefined ? {} : { details }) } };
  return NextResponse.json(body, { status: STATUS[code] });
}

export function validationFailed(err: ZodError) {
  return fail(
    "validation_failed",
    "The request is invalid.",
    err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
  );
}

/**
 * Database errors raised by our SQL functions use stable snake_case messages
 * (e.g. "invoice_not_found"). Map them to HTTP; anything unknown becomes a
 * generic 500 so internals are never leaked.
 */
const DB_ERRORS: Record<string, { code: ApiErrorCode; message: string }> = {
  invoice_not_found: { code: "not_found", message: "Invoice not found." },
  event_not_found: { code: "not_found", message: "Not found." },
  invoice_not_draft: { code: "conflict", message: "Only draft invoices can be edited or issued." },
  customer_not_found: { code: "validation_failed", message: "Choose a customer." },
  customer_archived: { code: "validation_failed", message: "That customer is archived. Restore them or choose another." },
  items_invalid: { code: "validation_failed", message: "The line items are not valid." },
  too_many_items: { code: "validation_failed", message: "An invoice can have up to 100 line items." },
  invoice_not_issued: { code: "conflict", message: "This invoice is not in an issued state." },
  invoice_locked: { code: "conflict", message: "Issued invoices cannot be edited." },
  invoice_has_no_items: { code: "validation_failed", message: "Add at least one line item." },
  invoice_total_not_positive: { code: "validation_failed", message: "The invoice total must be greater than zero." },
  invoice_has_payments: { code: "conflict", message: "An invoice with payments cannot be cancelled." },
  invoice_has_credits: { code: "conflict", message: "An invoice with credit notes cannot be cancelled." },
  invoice_fully_credited: { code: "conflict", message: "This invoice has already been fully credited." },
  credit_reason_required: { code: "validation_failed", message: "Describe what changed." },
  credit_reason_too_long: { code: "validation_failed", message: "Keep the reason to 500 characters or fewer." },
  credit_items_invalid: { code: "validation_failed", message: "Choose at least one line to credit." },
  credit_quantity_invalid: { code: "validation_failed", message: "A credited quantity can't be more than the invoiced quantity." },
  credit_amount_invalid: { code: "validation_failed", message: "Enter an amount greater than zero." },
  credit_total_not_positive: { code: "validation_failed", message: "The credit must be greater than zero." },
  credit_exceeds_invoice: { code: "validation_failed", message: "That is more than is left to credit on this invoice." },
  idempotency_key_invalid: { code: "validation_failed", message: "Missing request key." },
  payment_not_found: { code: "not_found", message: "Payment not found." },
  payment_exceeds_balance: { code: "validation_failed", message: "The payment is more than the outstanding balance." },
  payment_amount_invalid: { code: "validation_failed", message: "Enter a payment amount greater than zero." },
  payment_date_invalid: { code: "validation_failed", message: "The payment date cannot be in the future." },
  rate_limited: { code: "rate_limited", message: "Too many emails sent recently. Try again later." },
  quote_not_found: { code: "not_found", message: "Quote not found." },
  quote_not_draft: { code: "conflict", message: "Only draft quotes can be edited or finalised." },
  quote_locked: { code: "conflict", message: "Finalised quotes cannot be edited." },
  quote_has_no_items: { code: "validation_failed", message: "Add at least one line item." },
  quote_total_not_positive: { code: "validation_failed", message: "The quote total must be greater than zero." },
  quote_not_issued: { code: "conflict", message: "Finalise the quote before sending it." },
  quote_not_open: { code: "conflict", message: "This quote has already been answered." },
  quote_expired: { code: "conflict", message: "This quote has expired. Copy it to a new quote with fresh dates." },
  quote_not_accepted: { code: "conflict", message: "Only an accepted quote can be turned into an invoice." },
  decision_invalid: { code: "validation_failed", message: "Choose accepted or declined." },
};

/** Friendly text for one of our stable SQL error messages, or null if it is not one. */
export function fromDbMessage(message: string): string | null {
  return DB_ERRORS[message]?.message ?? null;
}

export function fromDbError(err: { message: string; code?: string }) {
  const known = DB_ERRORS[err.message];
  if (known) return fail(known.code, known.message);
  if (err.code === "42501") return fail("forbidden", "You do not have access to this resource.");
  if (err.code === "23503") return fail("conflict", "This record is referenced by other records.");
  if (err.code === "23505") return fail("conflict", "A record with these details already exists.");
  console.error("[api] unexpected database error", { code: err.code });
  return fail("internal", "Something went wrong.");
}

/** Maps anything a service or handler can throw to the API envelope. Unknown errors become a generic 500. */
export function fromError(e: unknown) {
  if (e instanceof ServiceError) return fail(e.code, e.message, e.fieldErrors);
  if (e instanceof DbError) return fromDbError(e);
  if (e instanceof ZodError) return validationFailed(e);
  console.error("[api] unhandled error", e instanceof Error ? e.name : "unknown");
  return fail("internal", "Something went wrong.");
}
