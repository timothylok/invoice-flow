import { describe, expect, it } from "vitest";
import { loginSchema, registerSchema, resetSchema } from "@/lib/validation/auth";

describe("auth validation", () => {
  it("normalises email case and whitespace", () => {
    const r = loginSchema.parse({ email: "  Tim@Example.COM ", password: "x" });
    expect(r.email).toBe("tim@example.com");
  });

  it("rejects short passwords on register but not on login", () => {
    const base = { fullName: "T", businessName: "B", email: "a@b.co" };
    expect(registerSchema.safeParse({ ...base, password: "short" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, password: "long-enough-1" }).success).toBe(true);
    expect(loginSchema.safeParse({ email: "a@b.co", password: "x" }).success).toBe(true);
  });

  it("requires names and a valid email", () => {
    expect(registerSchema.safeParse({ fullName: " ", businessName: "B", email: "a@b.co", password: "long-enough-1" }).success).toBe(false);
    expect(registerSchema.safeParse({ fullName: "T", businessName: "B", email: "nope", password: "long-enough-1" }).success).toBe(false);
  });

  it("rejects passwords longer than bcrypt's 72 bytes", () => {
    expect(registerSchema.safeParse({ fullName: "T", businessName: "B", email: "a@b.co", password: "x".repeat(73) }).success).toBe(false);
  });

  it("reset requires matching confirmation", () => {
    const r = resetSchema.safeParse({ password: "long-enough-1", confirm: "different-1" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].path).toEqual(["confirm"]);
  });
});
