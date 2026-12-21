import { useId, type ComponentProps, type ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

function Message({ id, error, hint }: { id: string; error?: string; hint?: string }) {
  if (error) {
    return (
      <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
        {error}
      </p>
    );
  }
  return hint ? (
    <p id={`${id}-hint`} className="text-sm text-muted-foreground">
      {hint}
    </p>
  ) : null;
}

const describedBy = (id: string, error?: string, hint?: string) =>
  error ? `${id}-error` : hint ? `${id}-hint` : undefined;

type Shared = { label: string; error?: string; hint?: string };

export function TextareaField({ label, error, hint, id, ...props }: Shared & ComponentProps<typeof Textarea>) {
  const auto = useId();
  const fieldId = id ?? auto;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={fieldId}>{label}</Label>
      <Textarea id={fieldId} aria-invalid={error ? true : undefined} aria-describedby={describedBy(fieldId, error, hint)} {...props} />
      <Message id={fieldId} error={error} hint={hint} />
    </div>
  );
}

/** Native <select>: works with FormData and gives phones their own picker. */
export function SelectField({
  label,
  error,
  hint,
  id,
  children,
  className,
  ...props
}: Shared & ComponentProps<"select"> & { children: ReactNode }) {
  const auto = useId();
  const fieldId = id ?? auto;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={fieldId}>{label}</Label>
      <select
        id={fieldId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, error, hint)}
        className={cn(
          "h-10 w-full rounded-lg border border-input bg-transparent px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive md:text-sm",
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <Message id={fieldId} error={error} hint={hint} />
    </div>
  );
}

export function CheckboxField({ label, hint, id, ...props }: { label: string; hint?: string } & ComponentProps<"input">) {
  const auto = useId();
  const fieldId = id ?? auto;
  return (
    <div className="flex items-start gap-3">
      <input
        id={fieldId}
        type="checkbox"
        aria-describedby={hint ? `${fieldId}-hint` : undefined}
        className="mt-1 size-5 shrink-0 rounded border-input accent-[var(--primary)]"
        {...props}
      />
      <div className="space-y-0.5">
        <Label htmlFor={fieldId} className="text-sm font-medium">
          {label}
        </Label>
        {hint ? (
          <p id={`${fieldId}-hint`} className="text-sm text-muted-foreground">
            {hint}
          </p>
        ) : null}
      </div>
    </div>
  );
}
