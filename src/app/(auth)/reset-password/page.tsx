import type { Metadata } from "next";
import { ResetPasswordForm } from "../auth-forms";

export const metadata: Metadata = { title: "Choose a new password" };

export default function ResetPasswordPage() {
  return (
    <>
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Choose a new password</h1>
      <p className="mb-6 text-sm text-muted-foreground">Use the link from your email to get here.</p>
      <ResetPasswordForm />
    </>
  );
}
