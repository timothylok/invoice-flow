"use client";

import { useActionState, useState } from "react";
import { Ban, Send, Trash2 } from "lucide-react";
import { FormBanner } from "@/components/ui/form-banner";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import type { FormState } from "@/lib/forms";

type Action = (prev: FormState) => Promise<FormState>;

/** Click once to arm, click again to confirm: avoids accidental destructive taps without a browser dialog. */
function Confirmed({ action, label, confirmLabel, warning, icon, variant }: { action: Action; label: string; confirmLabel: string; warning: string; icon: React.ReactNode; variant: "outline" | "destructive" }) {
  const [state, run, pending] = useActionState(action, {} as FormState);
  const [armed, setArmed] = useState(false);
  return (
    <form action={run} className="space-y-2">
      {armed ? (
        <div className="space-y-2 rounded-lg border border-destructive/40 p-3">
          <p className="text-sm">{warning}</p>
          <div className="flex gap-2">
            <SubmitButton pending={pending} variant="destructive">
              {confirmLabel}
            </SubmitButton>
            <Button type="button" variant="outline" onClick={() => setArmed(false)} disabled={pending}>
              Keep it
            </Button>
          </div>
        </div>
      ) : (
        <Button type="button" variant={variant} onClick={() => setArmed(true)}>
          {icon} {label}
        </Button>
      )}
      <FormBanner state={state} />
    </form>
  );
}

export function IssueButton({ action }: { action: Action }) {
  const [state, run, pending] = useActionState(action, {} as FormState);
  return (
    <form action={run} className="space-y-2">
      <SubmitButton pending={pending}>
        <Send aria-hidden /> Issue invoice
      </SubmitButton>
      <FormBanner state={state} />
    </form>
  );
}

export function CancelInvoiceButton({ action }: { action: Action }) {
  return (
    <Confirmed
      action={action}
      label="Cancel invoice"
      confirmLabel="Yes, cancel invoice"
      warning="This voids the invoice. Its number stays used and is never reissued. You can't undo this."
      icon={<Ban aria-hidden />}
      variant="outline"
    />
  );
}

export function DeleteDraftButton({ action }: { action: Action }) {
  return (
    <Confirmed
      action={action}
      label="Delete draft"
      confirmLabel="Yes, delete draft"
      warning="This permanently deletes the draft. It has no invoice number yet, so nothing is lost from your sequence."
      icon={<Trash2 aria-hidden />}
      variant="outline"
    />
  );
}
