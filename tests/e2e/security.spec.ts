import { expect, test } from "@playwright/test";

test("responses carry security headers and no framework banner", async ({ request }) => {
  for (const path of ["/login", "/api/v1/dashboard"]) {
    const res = await request.get(path);
    const h = res.headers();
    expect(h["x-content-type-options"], path).toBe("nosniff");
    expect(h["x-frame-options"], path).toBe("DENY");
    expect(h["referrer-policy"], path).toBe("strict-origin-when-cross-origin");
    expect(h["permissions-policy"], path).toContain("camera=()");
    expect(h["strict-transport-security"], path).toContain("max-age=");
    expect(h["x-powered-by"], path).toBeUndefined();
  }
});

test("protected pages and the API refuse signed-out visitors", async ({ request, page }) => {
  for (const path of ["/api/v1/invoices", "/api/v1/customers", "/api/v1/business", "/api/v1/dashboard"]) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(401);
    expect((await res.json()).error.code).toBe("unauthorized");
  }
  await page.goto("/invoices");
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
});
