/**
 * Cloudflare Turnstile gate for the public auth forms (login, register, forgot password).
 * Supabase verifies the token itself once CAPTCHA is enabled in its dashboard; the app only
 * has to pass it along. With no site key configured (local dev, tests) the gate is off and
 * nothing is sent, so Supabase must have CAPTCHA off too.
 */
export const TURNSTILE_FIELD = "cf-turnstile-response";

export const CAPTCHA_ERROR = "Please complete the security check and try again.";

export type CaptchaResult = { ok: true; options: { captchaToken?: string } } | { ok: false };

export function readCaptcha(
  formData: FormData,
  siteKey: string | undefined = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
): CaptchaResult {
  if (!siteKey) return { ok: true, options: {} };
  const token = formData.get(TURNSTILE_FIELD);
  if (typeof token !== "string" || token.trim() === "") return { ok: false };
  return { ok: true, options: { captchaToken: token } };
}
