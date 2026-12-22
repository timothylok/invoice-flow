"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { CAPTCHA_ERROR, readCaptcha } from "@/lib/auth/captcha";
import { safeNextPath } from "@/lib/auth/safe-redirect";
import { echo, formStrings, zodFieldErrors as fieldErrors, type FormState } from "@/lib/forms";
import { forgotSchema, loginSchema, registerSchema, resetSchema } from "@/lib/validation/auth";

async function appUrl(): Promise<string> {
  const configured = process.env.NEXT_PUBLIC_APP_URL;
  if (configured) return configured.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "http";
  return `${proto}://${host}`;
}

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const keep = echo(formStrings(formData), ["email"]);
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error.issues), values: keep };

  const captcha = readCaptcha(formData);
  if (!captcha.ok) return { error: CAPTCHA_ERROR, values: keep };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ ...parsed.data, options: captcha.options });
  // One generic message: don't reveal whether the email exists.
  if (error) return { error: "Incorrect email or password.", values: keep };

  redirect(safeNextPath(String(formData.get("next") ?? "")));
}

export async function signUp(_prev: FormState, formData: FormData): Promise<FormState> {
  const keep = echo(formStrings(formData), ["fullName", "businessName", "email"]);
  const parsed = registerSchema.safeParse({
    fullName: formData.get("fullName"),
    businessName: formData.get("businessName"),
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error.issues), values: keep };

  const captcha = readCaptcha(formData);
  if (!captcha.ok) return { error: CAPTCHA_ERROR, values: keep };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      ...captcha.options,
      data: { full_name: parsed.data.fullName, business_name: parsed.data.businessName },
      emailRedirectTo: `${await appUrl()}/auth/callback?next=/dashboard`,
    },
  });
  if (error) {
    if (error.code === "weak_password") return { fieldErrors: { password: "Choose a stronger password." }, values: keep };
    return { error: "We couldn't create your account. Please try again.", values: keep };
  }
  // Email confirmation on: no session yet. Same message whether or not the address already exists.
  if (!data.session) {
    return { notice: "Check your email to confirm your account, then sign in." };
  }
  redirect("/dashboard");
}

export async function requestPasswordReset(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = forgotSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error.issues), values: echo(formStrings(formData), ["email"]) };

  const captcha = readCaptcha(formData);
  if (!captcha.ok) return { error: CAPTCHA_ERROR, values: echo(formStrings(formData), ["email"]) };

  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${await appUrl()}/auth/callback?next=/reset-password`,
    ...captcha.options,
  });
  // Always the same response, so the form can't be used to discover accounts.
  return { notice: "If an account exists for that email, a reset link is on its way." };
}

export async function updatePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = resetSchema.safeParse({
    password: formData.get("password"),
    confirm: formData.get("confirm"),
  });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error.issues) };

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) {
    return { error: "This reset link has expired. Request a new one." };
  }
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (error.code === "same_password") return { fieldErrors: { password: "Choose a different password." } };
    if (error.code === "weak_password") return { fieldErrors: { password: "Choose a stronger password." } };
    return { error: "We couldn't update your password. Please try again." };
  }
  redirect("/dashboard");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
