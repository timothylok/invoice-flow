"use client";

import { useActionState } from "react";
import { FormBanner } from "@/components/ui/form-banner";
import { Field } from "@/components/ui/form-field";
import { CheckboxField, SelectField, TextareaField } from "@/components/ui/form-controls";
import { SubmitButton } from "@/components/ui/submit-button";
import { fieldValue, type FormState } from "@/lib/forms";
import { minorToInput } from "@/lib/money";
import { UNIT_TYPES } from "@/lib/validation/item";
import type { CatalogueItem } from "@/services/types";
import { saveItem } from "./actions";

const initial: FormState = {};

const UNIT_LABELS: Record<(typeof UNIT_TYPES)[number], string> = {
  each: "each",
  hour: "per hour",
  day: "per day",
  week: "per week",
  month: "per month",
  job: "per job",
  item: "per item",
  kg: "per kg",
  m: "per metre",
  m2: "per m²",
};

export function ItemForm({ item, currency }: { item?: CatalogueItem; currency: string }) {
  const [state, action, pending] = useActionState(saveItem.bind(null, item?.id ?? null), initial);
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-5" noValidate>
      <FormBanner state={state} />
      <Field label="Item name" name="name" defaultValue={fieldValue(state, "name", item?.name)} required autoComplete="off" error={e.name} />
      <TextareaField label="Description" name="description" rows={3} defaultValue={fieldValue(state, "description", item?.description)} error={e.description} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          label={`Unit price (${currency}, excl. GST)`}
          name="unit_price"
          inputMode="decimal"
          defaultValue={fieldValue(state, "unit_price", item ? minorToInput(item.unit_price_minor) : "")}
          placeholder="150.00"
          error={e.unit_price}
        />
        <SelectField label="Unit" name="unit_type" defaultValue={fieldValue(state, "unit_type", item?.unit_type ?? "each")} error={e.unit_type}>
          {UNIT_TYPES.map((u) => (
            <option key={u} value={u}>
              {UNIT_LABELS[u]}
            </option>
          ))}
        </SelectField>
      </div>
      {item ? <CheckboxField label="Active" name="active" defaultChecked={state.values ? state.values.active === "on" : item.active} hint="Inactive items are hidden when creating invoices." /> : null}
      <SubmitButton pending={pending} size="lg" className="w-full sm:w-auto">
        {item ? "Save changes" : "Add item"}
      </SubmitButton>
    </form>
  );
}
