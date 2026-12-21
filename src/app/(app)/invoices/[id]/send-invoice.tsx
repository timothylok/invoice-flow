"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SubmitButton } from "@/components/ui/submit-button";
import { sendInvoiceAction, type SendInvoiceResult } from "../actions";

/** crypto.randomUUID needs a secure context; fall back so plain-http LAN testing still works. */
function newKey(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}

type Step = "form" | "confirm" | "done";

/** Also used for quotes: pass `docLabel`, `summary` and the quote's `sendAction`. */
export function SendInvoice({
  invoiceId,
  invoiceNumber,
  defaultEmail,
  amountDue,
  mode,
  docLabel = "invoice",
  summary,
  sendAction = sendInvoiceAction,
}: {
  invoiceId: string;
  invoiceNumber: string;
  defaultEmail: string;
  amountDue: string;
  mode: "ready" | "disabled";
  docLabel?: string;
  summary?: string;
  sendAction?: (id: string, payload: unknown) => Promise<SendInvoiceResult>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("form");
  const [email, setEmail] = useState(defaultEmail);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  // One key per send attempt. It only changes after a definite failure, so a retry
  // after a dropped response or a double-click can never produce a second email.
  const [key, setKey] = useState(newKey);
  const [pending, start] = useTransition();

  if (mode === "disabled") {
    return (
      <p role="note" className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
        Email sending isn&apos;t set up yet. Download the PDF and send it yourself, or ask whoever manages this app to configure email.
      </p>
    );
  }

  function reset(next: boolean) {
    setOpen(next);
    if (next) {
      setStep("form");
      setError(null);
      setFieldError(null);
    }
  }

  function review(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setFieldError("Enter a valid email address.");
      return;
    }
    setFieldError(null);
    setError(null);
    setEmail(trimmed);
    setStep("confirm");
  }

  function send() {
    setError(null);
    start(async () => {
      try {
        const r = await sendAction(invoiceId, { recipient_email: email, message, idempotency_key: key });
        if (r.ok) {
          setStep("done");
          router.refresh();
          return;
        }
        if (r.fieldErrors?.recipient_email) {
          setFieldError(r.fieldErrors.recipient_email);
          setStep("form");
          return;
        }
        setError(r.error ?? "Could not send.");
        // A definite failure is final for this key: the next attempt needs a new one.
        if (r.status === "failed") setKey(newKey());
      } catch {
        // Outcome unknown (e.g. connection dropped). Keep the key: resending is safe, it cannot double-send.
        setError("We couldn't confirm whether it was sent. Check the email history below, or try again: it won't send twice.");
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={reset}>
      <DialogTrigger render={<Button type="button" className="w-full" />}>
        <Mail aria-hidden /> Send by email
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Send {invoiceNumber}</DialogTitle>
          <DialogDescription>The {docLabel} goes as a PDF attachment. Replies go to your business email.</DialogDescription>
        </DialogHeader>

        {step === "form" ? (
          <form onSubmit={review} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="send-to">Send to</Label>
              <Input id="send-to" type="email" inputMode="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={fieldError ? true : undefined} aria-describedby={fieldError ? "send-to-error" : undefined} />
              {fieldError ? (
                <p id="send-to-error" role="alert" className="text-sm text-destructive">
                  {fieldError}
                </p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="send-message">Message (optional)</Label>
              <Textarea id="send-message" rows={3} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="submit">Review</Button>
            </DialogFooter>
          </form>
        ) : null}

        {step === "confirm" ? (
          <div className="space-y-4">
            <p className="text-sm">
              Send {docLabel} <strong>{invoiceNumber}</strong> ({summary ?? `${amountDue} due`}) to <strong className="break-all">{email}</strong>?
            </p>
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setStep("form")} disabled={pending}>
                Back
              </Button>
              <SubmitButton type="button" pending={pending} onClick={send}>
                Send {docLabel}
              </SubmitButton>
            </DialogFooter>
          </div>
        ) : null}

        {step === "done" ? (
          <div className="space-y-4">
            <p role="status" className="text-sm">
              Handed to the email service for <strong className="break-all">{email}</strong>. That means it was accepted for sending, not that it has reached their inbox.
            </p>
            <DialogFooter>
              <Button type="button" onClick={() => setOpen(false)}>
                Done
              </Button>
            </DialogFooter>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
