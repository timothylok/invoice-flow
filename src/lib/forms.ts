export type FormState = {
  error?: string;
  fieldErrors?: Record<string, string>;
  notice?: string;
  /**
   * The submitted (non-secret) values, returned on failure. React 19 resets a form after every
   * action, so without these a validation error would wipe what the user typed.
   */
  values?: Record<string, string>;
};

/** Value to show in a field: what the user last submitted, else the saved value. */
export function fieldValue(state: FormState, key: string, saved: string | null | undefined): string {
  return state.values?.[key] ?? saved ?? "";
}

/** Subset of submitted values that is safe to echo back (never include passwords). */
export function echo(values: Record<string, string>, keys: string[]): Record<string, string> {
  return Object.fromEntries(keys.filter((k) => k in values).map((k) => [k, values[k]]));
}

/** First message per field, keyed by the top-level path segment. */
export function zodFieldErrors(
  issues: { path: PropertyKey[]; message: string }[],
  /** Maps schema keys to form input names, e.g. { unit_price_minor: "unit_price" }. */
  rename: Record<string, string> = {},
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of issues) {
    const raw = String(i.path[0] ?? "form");
    const key = rename[raw] ?? raw;
    out[key] ??= i.message;
  }
  return out;
}

/** FormData -> plain string record (File entries and missing values are skipped / empty). */
export function formStrings(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of formData.entries()) {
    if (typeof v === "string") out[k] = v;
  }
  return out;
}
