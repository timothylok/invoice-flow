import { describe, expect, it } from "vitest";
import { isActive, navItems } from "@/components/layout/nav-items";

describe("isActive", () => {
  it("matches exact and nested paths", () => {
    expect(isActive("/invoices", "/invoices")).toBe(true);
    expect(isActive("/invoices/abc", "/invoices")).toBe(true);
  });

  it("does not match a shared prefix that is a different route", () => {
    expect(isActive("/invoices-archive", "/invoices")).toBe(false);
  });

  it("treats every settings page as the settings tab", () => {
    expect(isActive("/settings/invoicing", "/settings/business")).toBe(true);
  });
});

describe("navItems", () => {
  it("shows at most four items in the mobile bar", () => {
    expect(navItems.filter((i) => i.mobile).length).toBeLessThanOrEqual(4);
  });
});
