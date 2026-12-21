"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/form-field";
import { fieldValue, type FormState } from "@/lib/forms";
import { requestPasswordReset, signIn, signUp, updatePassword } from "./actions";

const initial: FormState = {};

function Banner({ state }: { state: FormState }) {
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

function Submit({ pending, children }: { pending: boolean; children: React.ReactNode }) {
  return (
    <Button type="submit" size="lg" className="w-full" disabled={pending}>
      {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
      {children}
    </Button>
  );
}

export function LoginForm({ next, linkError }: { next?: string; linkError?: boolean }) {
  const [state, action, pending] = useActionState(signIn, initial);
  return (
    <form action={action} className="space-y-4" noValidate>
      {linkError ? (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          That link has expired or was already used. Sign in or request a new one.
        </p>
      ) : null}
      <Banner state={state} />
      <input type="hidden" name="next" value={next ?? ""} />
      <Field label="Email" name="email" type="email" autoComplete="email" inputMode="email" required defaultValue={fieldValue(state, "email", "")} error={state.fieldErrors?.email} />
      <Field label="Password" name="password" type="password" autoComplete="current-password" required error={state.fieldErrors?.password} />
      <Submit pending={pending}>Sign in</Submit>
      <div className="flex justify-between text-sm">
        <Link href="/forgot-password" className="text-primary hover:underline">
          Forgot password?
        </Link>
        <Link href="/register" className="text-primary hover:underline">
          Create an account
        </Link>
      </div>
    </form>
  );
}

export function RegisterForm() {
  const [state, action, pending] = useActionState(signUp, initial);
  return (
    <form action={action} className="space-y-4" noValidate>
      <Banner state={state} />
      <Field label="Your name" name="fullName" autoComplete="name" required defaultValue={fieldValue(state, "fullName", "")} error={state.fieldErrors?.fullName} />
      <Field label="Business name" name="businessName" autoComplete="organization" required defaultValue={fieldValue(state, "businessName", "")} error={state.fieldErrors?.businessName} />
      <Field label="Email" name="email" type="email" autoComplete="email" inputMode="email" required defaultValue={fieldValue(state, "email", "")} error={state.fieldErrors?.email} />
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        hint="At least 8 characters."
        error={state.fieldErrors?.password}
      />
      <Submit pending={pending}>Create account</Submit>
      <p className="text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href="/login" className="text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, initial);
  return (
    <form action={action} className="space-y-4" noValidate>
      <Banner state={state} />
      <Field label="Email" name="email" type="email" autoComplete="email" inputMode="email" required defaultValue={fieldValue(state, "email", "")} error={state.fieldErrors?.email} />
      <Submit pending={pending}>Send reset link</Submit>
      <p className="text-center text-sm">
        <Link href="/login" className="text-primary hover:underline">
          Back to sign in
        </Link>
      </p>
    </form>
  );
}

export function ResetPasswordForm() {
  const [state, action, pending] = useActionState(updatePassword, initial);
  return (
    <form action={action} className="space-y-4" noValidate>
      <Banner state={state} />
      <Field
        label="New password"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        hint="At least 8 characters."
        error={state.fieldErrors?.password}
      />
      <Field label="Confirm new password" name="confirm" type="password" autoComplete="new-password" required error={state.fieldErrors?.confirm} />
      <Submit pending={pending}>Update password</Submit>
    </form>
  );
}
