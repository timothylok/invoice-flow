import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/lib/auth/safe-redirect";

describe("safeNextPath", () => {
  it("keeps same-origin relative paths with query strings", () => {
    expect(safeNextPath("/invoices/new?customer=1")).toBe("/invoices/new?customer=1");
  });

  it.each([
    ["absolute URL", "https://evil.example/phish"],
    ["protocol-relative", "//evil.example"],
    ["backslash trick", "/\\evil.example"],
    ["javascript scheme", "javascript:alert(1)"],
    ["no leading slash", "dashboard"],
    ["newline injection", "/ok\r\nSet-Cookie: x=1"],
  ])("rejects %s", (_name, input) => {
    expect(safeNextPath(input)).toBe("/dashboard");
  });

  it("falls back for missing values", () => {
    expect(safeNextPath(null)).toBe("/dashboard");
    expect(safeNextPath("")).toBe("/dashboard");
    expect(safeNextPath(undefined, "/x")).toBe("/x");
  });
});
