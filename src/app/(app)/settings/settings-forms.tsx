"use client";

import { useActionState, useState } from "react";
import { FormBanner } from "@/components/ui/form-banner";
import { Field } from "@/components/ui/form-field";
import { CheckboxField, SelectField, TextareaField } from "@/components/ui/form-controls";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { bpToPercentInput } from "@/lib/money/percent";
import { fieldValue, type FormState } from "@/lib/forms";
import { CURRENCIES } from "@/lib/validation/business";
import type { Business } from "@/services/types";
import { removeLogo, saveBusinessProfile, saveInvoicingSettings, uploadLogo } from "./actions";

const initial: FormState = {};

export function BusinessProfileForm({ business }: { business: Business }) {
  const [state, action, pending] = useActionState(saveBusinessProfile, initial);
  const [gst, setGst] = useState(business.gst_registered);
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-5" noValidate>
      <FormBanner state={state} />
      <Field label="Business name" name="name" defaultValue={fieldValue(state, "name", business.name)} required autoComplete="organization" error={e.name} />
      <Field label="Contact person" name="contact_person" defaultValue={fieldValue(state, "contact_person", business.contact_person)} autoComplete="name" error={e.contact_person} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Business email" name="email" type="email" inputMode="email" defaultValue={fieldValue(state, "email", business.email)} error={e.email} />
        <Field label="Phone" name="phone" type="tel" defaultValue={fieldValue(state, "phone", business.phone)} autoComplete="tel" error={e.phone} />
      </div>
      <TextareaField label="Address" name="address" rows={3} defaultValue={fieldValue(state, "address", business.address)} error={e.address} />
      <Field label="Website" name="website" inputMode="url" defaultValue={fieldValue(state, "website", business.website)} placeholder="example.co.nz" error={e.website} />
      <div className="space-y-4 rounded-xl border p-4">
        <CheckboxField
          label="I'm registered for GST"
          name="gst_registered"
          // Uncontrolled on purpose: React resets forms after each action, which would desync a controlled checkbox.
          defaultChecked={state.values ? state.values.gst_registered === "on" : business.gst_registered}
          onChange={(ev) => setGst(ev.target.checked)}
          hint="GST is only added to your invoices if this is on."
        />
        {gst ? (
          <Field label="GST number" name="gst_number" inputMode="numeric" defaultValue={fieldValue(state, "gst_number", business.gst_number)} placeholder="123-456-789" error={e.gst_number} />
        ) : null}
      </div>
      <SubmitButton pending={pending} size="lg" className="w-full sm:w-auto">
        Save business details
      </SubmitButton>
    </form>
  );
}

export function InvoicingSettingsForm({ business }: { business: Business }) {
  const [state, action, pending] = useActionState(saveInvoicingSettings, initial);
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-5" noValidate>
      <FormBanner state={state} />
      <div className="grid gap-5 sm:grid-cols-2">
        <SelectField label="Currency" name="currency" defaultValue={fieldValue(state, "currency", business.currency)} error={e.currency}>
          {CURRENCIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </SelectField>
        <Field
          label="GST rate (%)"
          name="gst_rate"
          inputMode="decimal"
          defaultValue={fieldValue(state, "gst_rate", bpToPercentInput(business.gst_rate_bp))}
          hint="Only used if you're GST registered."
          error={e.gst_rate}
        />
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Invoice number prefix" name="invoice_prefix" defaultValue={fieldValue(state, "invoice_prefix", business.invoice_prefix)} hint="e.g. INV- gives INV-000001" error={e.invoice_prefix} />
        <Field
          label="Default payment terms (days)"
          name="default_payment_terms"
          inputMode="numeric"
          defaultValue={fieldValue(state, "default_payment_terms", String(business.default_payment_terms))}
          error={e.default_payment_terms}
        />
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Quote number prefix" name="quote_prefix" defaultValue={fieldValue(state, "quote_prefix", business.quote_prefix)} hint="e.g. QU- gives QU-000001" error={e.quote_prefix} />
        <Field
          label="Quotes valid for (days)"
          name="default_quote_validity_days"
          inputMode="numeric"
          defaultValue={fieldValue(state, "default_quote_validity_days", String(business.default_quote_validity_days))}
          error={e.default_quote_validity_days}
        />
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Bank account name" name="bank_account_name" defaultValue={fieldValue(state, "bank_account_name", business.bank_account_name)} error={e.bank_account_name} />
        <Field
          label="Bank account number"
          name="bank_account_number"
          inputMode="numeric"
          defaultValue={fieldValue(state, "bank_account_number", business.bank_account_number)}
          placeholder="12-3456-1234567-00"
          error={e.bank_account_number}
        />
      </div>
      <TextareaField
        label="Payment instructions"
        name="payment_instructions"
        rows={3}
        defaultValue={fieldValue(state, "payment_instructions", business.payment_instructions)}
        hint="Shown on every invoice, e.g. 'Please use the invoice number as the payment reference.'"
        error={e.payment_instructions}
      />
      <SubmitButton pending={pending} size="lg" className="w-full sm:w-auto">
        Save invoicing settings
      </SubmitButton>
    </form>
  );
}

export function LogoForm({ logoUrl }: { logoUrl: string | null }) {
  const [upState, upload, uploading] = useActionState(uploadLogo, initial);
  const [rmState, remove, removing] = useActionState(removeLogo, initial);
  // Show the result of whichever action the user ran last.
  const [last, setLast] = useState<"upload" | "remove">("upload");
  const state = last === "remove" ? rmState : upState;
  return (
    <div className="space-y-4">
      <FormBanner state={state} />
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-muted">
          {logoUrl ? (
            // Signed, short-lived storage URL; next/image would need a remote pattern for no benefit here.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt="Your business logo" className="max-h-full max-w-full object-contain" />
          ) : (
            <span className="text-xs text-muted-foreground">No logo</span>
          )}
        </div>
        <form action={upload} onSubmit={() => setLast("upload")} className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center">
          <input
            type="file"
            name="logo"
            accept="image/png,image/jpeg,image/webp"
            aria-label="Logo file"
            className="w-full min-w-0 flex-1 text-sm file:mr-3 file:rounded-lg file:border file:bg-background file:px-3 file:py-2 file:text-sm"
          />
          <SubmitButton pending={uploading} variant="outline">
            Upload
          </SubmitButton>
        </form>
      </div>
      <p className="text-sm text-muted-foreground">PNG, JPEG or WebP, up to 1 MB. Shown on your invoice PDFs.</p>
      {logoUrl ? (
        <form action={remove} onSubmit={() => setLast("remove")}>
          <Button type="submit" variant="ghost" size="sm" disabled={removing}>
            Remove logo
          </Button>
        </form>
      ) : null}
    </div>
  );
}
