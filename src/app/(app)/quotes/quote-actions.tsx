"use client";

import { useActionState, useState } from "react";
import { FormBanner } from "@/components/ui/form-banner";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import type { FormState } from "@/lib/forms";

type Action = (prev: FormState) => Promise<FormState>;

/** One server action behind one button. `confirm` adds a second tap (no browser dialog). */
export function QuoteActionButton({
  action,
  children,
  variant = "default",
  confirm,
}: {
  action: Action;
  children: React.ReactNode;
  variant?: "default" | "outline" | "destructive";
  confirm?: { warning: string; label: string };
}) {
  const [state, run, pending] = useActionState(action, {} as FormState);
  const [armed, setArmed] = useState(false);
  return (
    <form action={run} className="space-y-2">
      {confirm && !armed ? (
        <Button type="button" variant={variant} className="w-full" onClick={() => setArmed(true)}>
          {children}
        </Button>
      ) : confirm ? (
        <div className="space-y-2 rounded-lg border border-destructive/40 p-3">
          <p className="text-sm">{confirm.warning}</p>
          <div className="flex gap-2">
            <SubmitButton pending={pending} variant="destructive">
              {confirm.label}
            </SubmitButton>
            <Button type="button" variant="outline" onClick={() => setArmed(false)} disabled={pending}>
              Keep it
            </Button>
          </div>
        </div>
      ) : (
        <SubmitButton pending={pending} variant={variant} className="w-full">
          {children}
        </SubmitButton>
      )}
      <FormBanner state={state} />
    </form>
  );
}
