"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Banknote } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/form-controls";
import { SubmitButton } from "@/components/ui/submit-button";
import { minorToInput, parseMoneyInput } from "@/lib/money";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from "@/lib/validation/payment";
import { recordPaymentAction } from "../actions";

function newKey(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function RecordPayment({ invoiceId, outstandingMinor, outstandingLabel, today }: { invoiceId: string; outstandingMinor: number; outstandingLabel: string; today: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(minorToInput(outstandingMinor));
  const [date, setDate] = useState(today);
  const [method, setMethod] = useState<string>("bank_transfer");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  // One key per payment. It only changes after a payment is recorded, so a double-click or a retry
  // after a dropped response returns the same payment instead of adding a second one.
  const [key, setKey] = useState(newKey);
  const [pending, start] = useTransition();

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      setAmount(minorToInput(outstandingMinor));
      setDate(today);
      setErrors({});
      setError(null);
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const minor = parseMoneyInput(amount);
    if (minor === null || minor <= 0) {
      setErrors({ amount: "Enter an amount like 150 or 150.00." });
      return;
    }
    if (minor > outstandingMinor) {
      setErrors({ amount: `That is more than the ${outstandingLabel} outstanding.` });
      return;
    }
    setErrors({});
    setError(null);
    start(async () => {
      try {
        const r = await recordPaymentAction(invoiceId, { amount_minor: minor, payment_date: date, payment_method: method, reference, notes, idempotency_key: key });
        if (r.ok) {
          setKey(newKey());
          setReference("");
          setNotes("");
          setOpen(false);
          router.refresh();
          return;
        }
        setErrors({ amount: r.fieldErrors?.amount_minor ?? "", date: r.fieldErrors?.payment_date ?? "" });
        setError(r.error ?? "Could not record the payment.");
      } catch {
        setError("We couldn't confirm that the payment was recorded. Check the payment history, or try again: it won't be recorded twice.");
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={<Button type="button" variant="outline" className="w-full" />}>
        <Banknote aria-hidden /> Record payment
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Record a payment</DialogTitle>
          <DialogDescription>{outstandingLabel} is outstanding. A payment recorded by mistake can be reversed from the history.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <Field label="Amount" inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} error={errors.amount || undefined} />
          <Field label="Payment date" type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} error={errors.date || undefined} />
          <SelectField label="Method" value={method} onChange={(e) => setMethod(e.target.value)}>
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>
                {PAYMENT_METHOD_LABELS[m]}
              </option>
            ))}
          </SelectField>
          <Field label="Reference (optional)" maxLength={100} value={reference} onChange={(e) => setReference(e.target.value)} />
          <Field label="Notes (optional)" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <SubmitButton pending={pending}>Record payment</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
