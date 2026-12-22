import { describe, expect, it } from "vitest";
import { CAPTCHA_ERROR, TURNSTILE_FIELD, readCaptcha } from "@/lib/auth/captcha";

function form(token?: string) {
  const f = new FormData();
  if (token !== undefined) f.set(TURNSTILE_FIELD, token);
  return f;
}

describe("readCaptcha", () => {
  it("is off without a site key: nothing required, nothing sent", () => {
    expect(readCaptcha(form(), "")).toEqual({ ok: true, options: {} });
    expect(readCaptcha(form(), undefined)).toEqual({ ok: true, options: {} });
    expect(readCaptcha(form("stray-token"), "")).toEqual({ ok: true, options: {} });
  });

  it("rejects a missing or blank token when a site key is set", () => {
    expect(readCaptcha(form(), "site-key")).toEqual({ ok: false });
    expect(readCaptcha(form(""), "site-key")).toEqual({ ok: false });
    expect(readCaptcha(form("   "), "site-key")).toEqual({ ok: false });
  });

  it("passes the token through to Supabase when a site key is set", () => {
    expect(readCaptcha(form("abc123"), "site-key")).toEqual({ ok: true, options: { captchaToken: "abc123" } });
  });

  it("has a user-facing error message", () => {
    expect(CAPTCHA_ERROR).toMatch(/security check/i);
  });
});
