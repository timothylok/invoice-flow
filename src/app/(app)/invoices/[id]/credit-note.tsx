"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileMinus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field } from "@/components/ui/form-field";
import { SubmitButton } from "@/components/ui/submit-button";
import { previewCredit, type CreditedSoFar } from "@/features/credit-notes/domain";
import { parseQuantityInput } from "@/features/invoices/domain";
import { formatMoney, parseMoneyInput } from "@/lib/money";
import { issueCreditNoteAction } from "../actions";

export type CreditLine = { id: string; description: string; quantity: string; quantityMilli: number; unitPriceMinor: number };

function newKey(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Issues a credit note. There is no draft: the credit note is numbered and frozen when confirmed, so the form shows
 * what it will come to first. The figure here is a preview; the database works out the real one.
 */
export function CreditNote({
  invoiceId,
  invoiceNumber,
  currency,
  gst,
  discountBp,
  taxRateBp,
  invoiceSubtotalMinor,
  prior,
  lines,
}: {
  invoiceId: string;
  invoiceNumber: string;
  currency: string;
  gst: boolean;
  discountBp: number;
  taxRateBp: number;
  invoiceSubtotalMinor: number;
  prior: CreditedSoFar;
  lines: CreditLine[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"all" | "choose">("all");
  const [qty, setQty] = useState<Record<string, string>>({});
  const [lumpDesc, setLumpDesc] = useState("");
  const [lumpAmount, setLumpAmount] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  // One key per credit note: a double-click or a retry after a dropped response returns the same one.
  const [key, setKey] = useState(newKey);
  const [pending, start] = useTransition();
  const money = (n: number) => formatMoney(n, currency);
  const left = invoiceSubtotalMinor - prior.subtotal_minor;

  const chosen = useMemo(() => {
    const items: ({ invoice_item_id: string; quantity: number } | { description: string; unit_price_minor: number })[] = [];
    const bad: Record<string, string> = {};
    let subtotal = 0;
    for (const l of lines) {
      const raw = (qty[l.id] ?? "").trim();
      if (!raw || raw === "0") continue;
      const milli = parseQuantityInput(raw);
      if (milli === null || milli > l.quantityMilli) {
        bad[l.id] = `Enter a quantity up to ${l.quantity}.`;
        continue;
      }
      items.push({ invoice_item_id: l.id, quantity: milli / 1000 });
      subtotal += Math.floor((milli * l.unitPriceMinor) / 1000 + 0.5);
    }
    if (lumpDesc.trim() || lumpAmount.trim()) {
      const minor = parseMoneyInput(lumpAmount);
      if (minor === null || minor <= 0) bad.lump = "Enter an amount like 150 or 150.00.";
      else if (!lumpDesc.trim()) bad.lumpDesc = "Describe the credit.";
      else {
        items.push({ description: lumpDesc.trim(), unit_price_minor: minor });
        subtotal += minor;
      }
    }
    return { items, subtotal, bad };
  }, [lines, qty, lumpDesc, lumpAmount]);

  const creditSubtotal = mode === "all" ? left : chosen.subtotal;
  const preview = creditSubtotal > 0 ? previewCredit({ discount_bp: discountBp, tax_rate_bp: taxRateBp, subtotal_minor: invoiceSubtotalMinor }, prior, creditSubtotal) : null;

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      setMode("all");
      setQty({});
      setLumpDesc("");
      setLumpAmount("");
      setReason("");
      setErrors({});
      setError(null);
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = mode === "choose" ? { ...chosen.bad } : {};
    if (!reason.trim()) next.reason = "Describe what changed.";
    if (mode === "choose" && chosen.items.length === 0 && Object.keys(next).length === 0) next.items = "Enter a quantity on at least one line, or an amount.";
    if (preview?.exceeds) next.items = `That is more than the ${money(left)} (excl. GST) left to credit on this invoice.`;
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    setError(null);
    start(async () => {
      try {
        const payload = mode === "all" ? { reason, credit_all: true, idempotency_key: key } : { reason, items: chosen.items, idempotency_key: key };
        const r = await issueCreditNoteAction(invoiceId, payload);
        if (r.ok) {
          setKey(newKey());
          setOpen(false);
          router.refresh();
          return;
        }
        setErrors({ reason: r.fieldErrors?.reason ?? "", items: r.fieldErrors?.items ?? "" });
        setError(r.error ?? "Could not issue the credit note.");
      } catch {
        setError("We couldn't confirm that the credit note was issued. Check the credit notes on this invoice, or try again: it won't be issued twice.");
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={<Button type="button" variant="outline" className="w-full" />}>
        <FileMinus aria-hidden /> Credit note
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Credit note for {invoiceNumber}</DialogTitle>
          <DialogDescription>Use this when the amount charged changes after the invoice was issued. It is numbered and can&apos;t be edited or deleted afterwards.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">What to credit</legend>
            <label className="flex items-start gap-2 text-sm">
              <input type="radio" name="mode" className="mt-1" checked={mode === "all"} onChange={() => setMode("all")} />
              <span>Everything left on the invoice ({money(left)} excl. GST)</span>
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input type="radio" name="mode" className="mt-1" checked={mode === "choose"} onChange={() => setMode("choose")} />
              <span>Choose lines or enter an amount</span>
            </label>
          </fieldset>

          {mode === "choose" ? (
            <div className="space-y-3">
              {lines.map((l) => (
                <Field
                  key={l.id}
                  label={`${l.description}: quantity to credit (invoiced ${l.quantity} × ${money(l.unitPriceMinor)})`}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0"
                  value={qty[l.id] ?? ""}
                  onChange={(e) => setQty((q) => ({ ...q, [l.id]: e.target.value }))}
                  error={errors[l.id] || undefined}
                />
              ))}
              <Field label="Or another amount: description" maxLength={1000} value={lumpDesc} onChange={(e) => setLumpDesc(e.target.value)} error={errors.lumpDesc || undefined} />
              <Field label={gst ? "Amount (excl. GST)" : "Amount"} inputMode="decimal" autoComplete="off" value={lumpAmount} onChange={(e) => setLumpAmount(e.target.value)} error={errors.lump || undefined} />
              {errors.items ? (
                <p role="alert" className="text-sm text-destructive">
                  {errors.items}
                </p>
              ) : null}
            </div>
          ) : null}

          <Field label="Reason (printed on the credit note)" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} error={errors.reason || undefined} />

          {preview && !preview.exceeds ? (
            <dl className="space-y-1 rounded-xl border bg-muted/40 p-3 text-sm" aria-label="Credit preview">
              <div className="flex justify-between">
                <dt>{gst ? "Credit (excl. GST)" : "Credit"}</dt>
                <dd>{money(preview.subtotal_minor)}</dd>
              </div>
              {preview.discount_minor > 0 ? (
                <div className="flex justify-between">
                  <dt>Discount</dt>
                  <dd>-{money(preview.discount_minor)}</dd>
                </div>
              ) : null}
              {gst ? (
                <div className="flex justify-between">
                  <dt>GST credited</dt>
                  <dd>{money(preview.tax_minor)}</dd>
                </div>
              ) : null}
              <div className="flex justify-between border-t pt-1 font-semibold">
                <dt>This credit note</dt>
                <dd>{money(preview.total_minor)}</dd>
              </div>
            </dl>
          ) : null}

          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <SubmitButton pending={pending}>Issue credit note</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
