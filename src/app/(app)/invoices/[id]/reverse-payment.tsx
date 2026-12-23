"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field } from "@/components/ui/form-field";
import { SubmitButton } from "@/components/ui/submit-button";
import { reversePaymentAction } from "../actions";

/** Reverses one payment. It stays in the history, marked reversed; repeating the action is harmless. */
export function ReversePayment({ invoiceId, paymentId, amountLabel }: { invoiceId: string; paymentId: string; amountLabel: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      setReason("");
      setError(null);
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    start(async () => {
      try {
        const r = await reversePaymentAction(invoiceId, paymentId, { reason });
        if (r.ok) {
          setOpen(false);
          router.refresh();
          return;
        }
        setError(r.error ?? "Could not reverse the payment.");
      } catch {
        setError("We couldn't confirm that the payment was reversed. Check the payment history, or try again: it won't be reversed twice.");
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={<Button type="button" variant="ghost" size="sm" className="h-auto px-0 text-destructive" aria-label={`Reverse payment of ${amountLabel}`} />}>
        Reverse
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reverse this payment?</DialogTitle>
          <DialogDescription>
            {amountLabel} will no longer count as received, and the invoice balance goes back up. The payment stays in the history, marked as reversed.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <Field label="Reason (optional)" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <SubmitButton pending={pending}>Reverse payment</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
