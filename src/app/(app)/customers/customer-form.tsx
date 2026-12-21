"use client";

import { useActionState } from "react";
import { FormBanner } from "@/components/ui/form-banner";
import { Field } from "@/components/ui/form-field";
import { TextareaField } from "@/components/ui/form-controls";
import { SubmitButton } from "@/components/ui/submit-button";
import { fieldValue, type FormState } from "@/lib/forms";
import type { Customer } from "@/services/types";
import { saveCustomer } from "./actions";

const initial: FormState = {};

export function CustomerForm({ customer }: { customer?: Customer }) {
  const [state, action, pending] = useActionState(saveCustomer.bind(null, customer?.id ?? null), initial);
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-5" noValidate>
      <FormBanner state={state} />
      <Field label="Customer name" name="name" defaultValue={fieldValue(state, "name", customer?.name)} required autoComplete="off" error={e.name} />
      <Field label="Company name" name="company_name" defaultValue={fieldValue(state, "company_name", customer?.company_name)} autoComplete="off" error={e.company_name} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Email" name="email" type="email" inputMode="email" defaultValue={fieldValue(state, "email", customer?.email)} autoComplete="off" error={e.email} />
        <Field label="Phone" name="phone" type="tel" defaultValue={fieldValue(state, "phone", customer?.phone)} autoComplete="off" error={e.phone} />
      </div>
      <TextareaField label="Billing address" name="billing_address" rows={3} defaultValue={fieldValue(state, "billing_address", customer?.billing_address)} error={e.billing_address} />
      <TextareaField label="Notes" name="notes" rows={3} defaultValue={fieldValue(state, "notes", customer?.notes)} hint="Only you can see these." error={e.notes} />
      <SubmitButton pending={pending} size="lg" className="w-full sm:w-auto">
        {customer ? "Save changes" : "Add customer"}
      </SubmitButton>
    </form>
  );
}
