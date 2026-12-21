import type { FormState } from "@/lib/forms";

export function FormBanner({ state }: { state: FormState }) {
  if (state.error) {
    return (
      <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
        {state.error}
      </p>
    );
  }
  if (state.notice) {
    return (
      <p role="status" className="rounded-lg bg-primary/10 px-3 py-2 text-sm text-primary">
        {state.notice}
      </p>
    );
  }
  return null;
}
