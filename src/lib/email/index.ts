import "server-only";
import { createMockProvider } from "./mock";
import { createResendProvider } from "./resend";
import type { EmailProvider } from "./types";

export type EmailMode = "resend" | "mock" | "disabled";

/** `disabled` unless explicitly configured: a missing key must never look like a working sender. */
export function getEmailMode(env: NodeJS.ProcessEnv = process.env): EmailMode {
  const wanted = env.EMAIL_PROVIDER?.trim() || (env.RESEND_API_KEY ? "resend" : "disabled");
  if (wanted === "mock") return "mock";
  if (wanted === "resend" && env.RESEND_API_KEY && env.RESEND_FROM_EMAIL) return "resend";
  return "disabled";
}

export function getEmailProvider(env: NodeJS.ProcessEnv = process.env): EmailProvider | null {
  const mode = getEmailMode(env);
  if (mode === "mock") return createMockProvider();
  if (mode === "resend") return createResendProvider(env.RESEND_API_KEY!);
  return null;
}

/** The fixed sending address. Customers reply to the business through Reply-To, so the sender can't be spoofed. */
export function getFromAddress(env: NodeJS.ProcessEnv = process.env): string {
  return env.RESEND_FROM_EMAIL?.trim() || "invoices@invoiceflow.invalid";
}

export * from "./types";
