"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { AlertTriangle, ArrowLeft, ArrowRight, Check, Plus, Trash2 } from "lucide-react";
import { Field } from "@/components/ui/form-field";
import { SelectField, TextareaField } from "@/components/ui/form-controls";
import { Button, buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { SubmitButton } from "@/components/ui/submit-button";
import { IDENTIFIER_THRESHOLD_MINOR, calculateTotals, milliToQuantityString, needsCustomerIdentifier, parseQuantityInput } from "@/features/invoices/domain";
import { addDays, isIsoDate } from "@/lib/dates";
import { formatMoney, minorToInput, parseMoneyInput } from "@/lib/money";
import { bpToPercentInput, parsePercentInput } from "@/lib/money/percent";
import { saveInvoiceAction } from "./actions";
import { saveQuoteAction } from "../quotes/actions";

export type EditorCustomer = { id: string; name: string; company_name: string | null; email: string | null; phone: string | null; billing_address: string | null };
export type EditorCatalogueItem = { id: string; name: string; description: string | null; unit_price_minor: number };
export type EditorInitial = {
  customer_id: string;
  issue_date: string;
  due_date: string;
  discount_bp: number;
  notes: string;
  payment_instructions: string;
  /** Quotes only: fixed-price quote or approximate estimate. */
  kind?: "quote" | "estimate";
  lines: { description: string; quantity_milli: number; unit_price_minor: number }[];
};

type Line = { key: number; description: string; quantity: string; price: string };
const STEPS = ["Customer", "Items", "Review"] as const;
// React keys only (never rendered), so a module counter is fine.
let keySeq = 0;
const newLine = (d = "", q = "1", p = ""): Line => ({ key: keySeq++, description: d, quantity: q, price: p });

/**
 * Shared editor for invoices and quotes/estimates. In quote mode the second date is "Valid until"
 * (stored as expiry_date), there are no payment instructions, and the final step finalises a quote.
 */
export function InvoiceEditor({
  mode = "invoice",
  invoiceId,
  customers,
  items,
  gst,
  currency,
  initial,
  today,
}: {
  invoiceId: string | null;
  customers: EditorCustomer[];
  items: EditorCatalogueItem[];
  gst: { registered: boolean; rateBp: number };
  currency: string;
  initial: EditorInitial;
  today: string;
  mode?: "invoice" | "quote";
}) {
  const quote = mode === "quote";
  const [kind, setKind] = useState<"quote" | "estimate">(initial.kind ?? "quote");
  const docName = quote ? (kind === "estimate" ? "estimate" : "quote") : "invoice";
  const dueName = quote ? "expiry date" : "due date";
  const [step, setStep] = useState(0);
  const [customerId, setCustomerId] = useState(initial.customer_id);
  const [issueDate, setIssueDate] = useState(initial.issue_date);
  const [dueDate, setDueDate] = useState(initial.due_date);
  const [discount, setDiscount] = useState(initial.discount_bp ? bpToPercentInput(initial.discount_bp) : "");
  const [notes, setNotes] = useState(initial.notes);
  const [payInstr, setPayInstr] = useState(initial.payment_instructions);
  const [lines, setLines] = useState<Line[]>(() =>
    initial.lines.length
      ? initial.lines.map((l) => newLine(l.description, milliToQuantityString(l.quantity_milli), minorToInput(l.unit_price_minor)))
      : [newLine()],
  );
  // Remembered after a partial failure (saved but couldn't issue) so a retry updates the same draft.
  const [draftId, setDraftId] = useState<string | null>(invoiceId);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const customer = customers.find((c) => c.id === customerId);
  const isBlank = (l: Line) => !l.description.trim() && !l.price.trim() && (l.quantity.trim() === "" || l.quantity.trim() === "1");

  const parsedLines = lines.filter((l) => !isBlank(l)).map((l) => ({ l, q: parseQuantityInput(l.quantity), p: parseMoneyInput(l.price) }));
  const discountBp = discount.trim() === "" ? 0 : parsePercentInput(discount);
  const totals = calculateTotals({
    lines: parsedLines.map(({ q, p }) => ({ quantity_milli: q ?? 0, unit_price_minor: p ?? 0 })),
    discount_bp: discountBp ?? 0,
    tax_rate_bp: gst.rateBp,
    gst_registered: gst.registered,
  });

  function validate(upTo: number): Record<string, string> {
    const e: Record<string, string> = {};
    if (!customerId) e.customer_id = "Choose a customer.";
    if (!isIsoDate(issueDate)) e.issue_date = "Enter a valid issue date.";
    if (!isIsoDate(dueDate)) e.due_date = `Enter a valid ${dueName}.`;
    else if (isIsoDate(issueDate) && dueDate < issueDate) e.due_date = `The ${dueName} can't be before the ${quote ? "quote" : "issue"} date.`;
    if (upTo >= 1) {
      if (discountBp === null) e.discount = "Enter a percentage between 0 and 100.";
      parsedLines.forEach(({ l, q, p }, i) => {
        if (!l.description.trim()) e[`line.${i}.description`] = "Describe this line.";
        if (q === null) e[`line.${i}.quantity`] = "Enter a quantity like 1 or 2.5.";
        if (p === null) e[`line.${i}.price`] = "Enter a price like 150 or 150.00.";
      });
      if (upTo >= 2 && parsedLines.length === 0) e.items = "Add at least one line.";
    }
    return e;
  }

  function go(to: number) {
    if (to > step) {
      // To the items step needs a valid customer and dates; to review also needs valid, non-empty lines.
      const need = validate(to === 1 ? 0 : 2);
      if (Object.keys(need).length) {
        setErrors(need);
        setBanner("Check the highlighted fields.");
        if (to === 2 && (need.customer_id || need.issue_date || need.due_date)) setStep(0);
        return;
      }
    }
    setErrors({});
    setBanner(null);
    setStep(to);
    window.scrollTo({ top: 0 });
  }

  function submit(intent: "draft" | "issue") {
    if (pending) return;
    const e = validate(intent === "issue" ? 2 : 1);
    if (Object.keys(e).length) {
      setErrors(e);
      setBanner("Check the highlighted fields.");
      if (e.customer_id || e.issue_date || e.due_date) setStep(0);
      else if (step === 2 && !e.items) setStep(1);
      return;
    }
    setErrors({});
    setBanner(null);
    startTransition(async () => {
      const common = {
        customer_id: customerId,
        issue_date: issueDate,
        discount_bp: discountBp ?? 0,
        notes,
        items: parsedLines.map(({ l, q, p }) => ({ description: l.description.trim(), quantity: (q as number) / 1000, unit_price_minor: p as number })),
      };
      const result = quote
        ? await saveQuoteAction(draftId, { ...common, kind, expiry_date: dueDate }, intent)
        : await saveInvoiceAction(draftId, { ...common, due_date: dueDate, payment_instructions: payInstr }, intent);
      // A successful save redirects, so we only get here on failure.
      if (result?.savedId) setDraftId(result.savedId);
      setBanner(result?.error ?? "Something went wrong.");
      if (result?.fieldErrors) {
        const fe = { ...result.fieldErrors };
        if (fe.expiry_date) fe.due_date ??= fe.expiry_date;
        setErrors(fe);
      }
    });
  }

  function update(key: number, patch: Partial<Line>) {
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }

  function addFromCatalogue(id: string) {
    const it = items.find((i) => i.id === id);
    if (!it) return;
    const description = (it.description ? `${it.name} - ${it.description}` : it.name).slice(0, 1000);
    setLines((ls) => [...ls.filter((l) => !isBlank(l)), newLine(description, "1", minorToInput(it.unit_price_minor))]);
  }

  const lineError = (i: number, f: string) => errors[`line.${i}.${f}`] ?? errors[`items.${i}.${f === "price" ? "unit_price_minor" : f}`];
  const needsIdentifier = !quote && needsCustomerIdentifier(totals.total_minor, customer);

  return (
    <div className="mx-auto max-w-3xl pb-44 md:pb-32">
      <ol className="mb-6 flex items-center gap-2 text-sm" aria-label="Progress">
        {STEPS.map((label, i) => (
          <li key={label} aria-current={i === step ? "step" : undefined} className="flex flex-1 items-center gap-2">
            <button
              type="button"
              onClick={() => go(i)}
              disabled={pending}
              className={`flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full border px-2 font-medium ${i === step ? "border-primary bg-primary text-primary-foreground" : i < step ? "border-primary/40 text-primary" : "text-muted-foreground"}`}
            >
              {i < step ? <Check className="size-4 shrink-0" aria-hidden /> : <span aria-hidden>{i + 1}</span>}
              <span className="truncate">{label}</span>
            </button>
          </li>
        ))}
      </ol>

      {banner ? (
        <p role="alert" className="mb-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {banner}
        </p>
      ) : null}

      {step === 0 ? (
        <section aria-label="Customer and dates" className="space-y-4">
          {quote ? (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Type</legend>
              <div className="grid grid-cols-2 gap-2">
                {(["quote", "estimate"] as const).map((k) => (
                  <label key={k} className={`flex min-h-11 cursor-pointer flex-col justify-center rounded-lg border px-3 py-2 text-sm ${kind === k ? "border-primary bg-primary/5" : ""}`}>
                    <span className="flex items-center gap-2 font-medium">
                      <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="accent-primary" />
                      {k === "quote" ? "Quote" : "Estimate"}
                    </span>
                    <span className="text-xs text-muted-foreground">{k === "quote" ? "Fixed price for the job" : "Best guess; final cost may differ"}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}
          <SelectField label="Customer" value={customerId} onChange={(e) => setCustomerId(e.target.value)} error={errors.customer_id}>
            <option value="">Choose a customer…</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.company_name ? ` (${c.company_name})` : ""}
              </option>
            ))}
          </SelectField>
          <p className="text-sm text-muted-foreground">
            Not listed?{" "}
            <Link href="/customers/new" className="text-primary hover:underline">
              Add a customer
            </Link>{" "}
            first (your draft isn&apos;t saved until you choose Save draft).
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={quote ? "Quote date" : "Issue date"}
              type="date"
              value={issueDate}
              onChange={(e) => {
                const v = e.target.value;
                // Keep the same payment terms when the issue date moves.
                if (isIsoDate(v) && isIsoDate(issueDate) && isIsoDate(dueDate)) {
                  const terms = Math.round((Date.parse(dueDate) - Date.parse(issueDate)) / 86_400_000);
                  setDueDate(addDays(v, Math.max(0, terms)));
                }
                setIssueDate(v);
              }}
              error={errors.issue_date}
            />
            <Field label={quote ? "Valid until" : "Due date"} type="date" value={dueDate} min={issueDate} onChange={(e) => setDueDate(e.target.value)} error={errors.due_date} />
          </div>
          <p className="text-xs text-muted-foreground">Dates are New Zealand dates. Today is {today}.</p>
        </section>
      ) : null}

      {step === 1 ? (
        <section aria-label="Line items" className="space-y-4">
          {errors.items ? (
            <p role="alert" className="text-sm text-destructive">
              {errors.items}
            </p>
          ) : null}
          <ul className="space-y-3">
            {lines.map((l, idx) => {
              const shown = parsedLines.findIndex((p) => p.l.key === l.key);
              const n = shown === -1 ? -1 : shown;
              const p = shown === -1 ? null : parsedLines[shown];
              const lineTotal = p && p.q !== null && p.p !== null ? calculateTotals({ lines: [{ quantity_milli: p.q, unit_price_minor: p.p }], discount_bp: 0, tax_rate_bp: 0, gst_registered: false }).subtotal_minor : null;
              return (
                <li key={l.key} className="space-y-3 rounded-2xl border bg-card p-3" data-testid="line">
                  <Field label={`Description (line ${idx + 1})`} value={l.description} maxLength={1000} onChange={(e) => update(l.key, { description: e.target.value })} error={lineError(n, "description")} />
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Quantity" inputMode="decimal" value={l.quantity} onChange={(e) => update(l.key, { quantity: e.target.value })} error={lineError(n, "quantity")} />
                    <Field label="Unit price" inputMode="decimal" placeholder="0.00" value={l.price} onChange={(e) => update(l.key, { price: e.target.value })} error={lineError(n, "price")} />
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">Line total {lineTotal === null ? "—" : formatMoney(lineTotal, currency)}</span>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((x) => x.key !== l.key) : [newLine()]))} aria-label={`Remove line ${idx + 1}`}>
                      <Trash2 aria-hidden /> Remove
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button type="button" variant="outline" onClick={() => setLines((ls) => [...ls, newLine()])} disabled={lines.length >= 100}>
              <Plus aria-hidden /> Add line
            </Button>
            {items.length ? (
              <div className="sm:w-64">
                <Label htmlFor="catalogue" className="sr-only">
                  Add from your items
                </Label>
                <select
                  id="catalogue"
                  value=""
                  onChange={(e) => addFromCatalogue(e.target.value)}
                  className="h-10 w-full rounded-lg border border-input bg-transparent px-2.5 text-base md:text-sm"
                >
                  <option value="">Add from your items…</option>
                  {items.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} · {formatMoney(i.unit_price_minor, currency)}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>
          <Field label="Discount (%)" inputMode="decimal" placeholder="0" value={discount} onChange={(e) => setDiscount(e.target.value)} error={errors.discount} hint="Optional. Applied to the subtotal before GST." />
          <TextareaField label={`Notes (shown on the ${docName})`} value={notes} maxLength={2000} onChange={(e) => setNotes(e.target.value)} rows={3} hint={quote ? "Scope, inclusions, exclusions, access notes." : undefined} />
          {quote ? null : <TextareaField
            label="Payment instructions"
            value={payInstr}
            maxLength={2000}
            onChange={(e) => setPayInstr(e.target.value)}
            rows={3}
            hint="Leave blank to use the instructions from your business settings."
          />}
        </section>
      ) : null}

      {step === 2 ? (
        <section aria-label="Review" className="space-y-4">
          <div className="rounded-2xl border bg-card p-4 text-sm">
            <p className="font-medium">{customer?.name ?? "No customer"}</p>
            {customer?.company_name ? <p className="text-muted-foreground">{customer.company_name}</p> : null}
            <p className="mt-2 text-muted-foreground">
              {quote ? `${kind === "estimate" ? "Estimate" : "Quote"} dated ${issueDate} · Valid until ${dueDate}` : `Issued ${issueDate} · Due ${dueDate}`}
            </p>
          </div>
          <ul className="divide-y rounded-2xl border bg-card text-sm">
            {parsedLines.map(({ l, q, p }, i) => (
              <li key={l.key} className="flex items-start justify-between gap-3 px-4 py-3">
                <span className="min-w-0 break-words">
                  {l.description}
                  <span className="block text-muted-foreground">
                    {q === null ? "?" : milliToQuantityString(q)} × {p === null ? "?" : formatMoney(p, currency)}
                  </span>
                </span>
                <span className="shrink-0 font-medium">{formatMoney(totals.lines[i] ?? 0, currency)}</span>
              </li>
            ))}
          </ul>
          {needsIdentifier ? (
            <p role="note" className="flex gap-2 rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-900">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                Invoices over {formatMoney(IDENTIFIER_THRESHOLD_MINOR, currency)} usually need your customer&apos;s name plus an address, email or phone. {customer?.name} has none saved.{" "}
                <Link href={`/customers/${customer?.id}`} className="underline">
                  Add details
                </Link>{" "}
                first, or issue anyway. This is a prompt, not tax advice.
              </span>
            </p>
          ) : null}
        </section>
      ) : null}

      <Totals totals={totals} gst={gst} currency={currency} showDiscount={totals.discount_minor > 0} />

      <div className="fixed inset-x-0 bottom-16 z-30 border-t bg-background/95 p-3 backdrop-blur md:bottom-0 md:left-64">
        <div className="mx-auto max-w-3xl">
          <p className="mb-2 flex justify-between text-sm" aria-live="polite">
            <span className="text-muted-foreground">{gst.registered ? "Total incl. GST" : "Total"}</span>
            <strong data-testid="bar-total">{formatMoney(totals.total_minor, currency)}</strong>
          </p>
        <div className="flex flex-wrap items-center gap-2">
          {step > 0 ? (
            <Button type="button" variant="outline" onClick={() => go(step - 1)} disabled={pending}>
              <ArrowLeft aria-hidden /> Back
            </Button>
          ) : (
            <Link href={`/${quote ? "quotes" : "invoices"}${draftId ? `/${draftId}` : ""}`} className={buttonVariants({ variant: "outline" })}>
              Cancel
            </Link>
          )}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" onClick={() => submit("draft")} disabled={pending}>
              Save draft
            </Button>
            {step < 2 ? (
              <Button type="button" onClick={() => go(step + 1)} disabled={pending}>
                Next <ArrowRight aria-hidden />
              </Button>
            ) : (
              <SubmitButton type="button" pending={pending} onClick={() => submit("issue")}>
                {quote ? `Finalise ${docName}` : "Issue invoice"}
              </SubmitButton>
            )}
          </div>
        </div>
        </div>
      </div>
    </div>
  );
}

function Totals({ totals, gst, currency, showDiscount }: { totals: ReturnType<typeof calculateTotals>; gst: { registered: boolean; rateBp: number }; currency: string; showDiscount: boolean }) {
  const row = (label: string, v: number, strong = false) => (
    <div className={`flex justify-between ${strong ? "text-base font-semibold" : "text-sm"}`}>
      <dt>{label}</dt>
      <dd data-testid={`total-${label.toLowerCase().replace(/[^a-z]+/g, "-")}`}>{formatMoney(v, currency)}</dd>
    </div>
  );
  return (
    <dl className="mt-6 space-y-1 rounded-2xl border bg-card p-4" aria-label="Totals">
      {row(gst.registered ? "Subtotal (excl. GST)" : "Subtotal", totals.subtotal_minor)}
      {showDiscount ? row("Discount", -totals.discount_minor) : null}
      {gst.registered ? row(`GST ${bpToPercentInput(gst.rateBp)}%`, totals.tax_minor) : null}
      {row("Total", totals.total_minor, true)}
    </dl>
  );
}
