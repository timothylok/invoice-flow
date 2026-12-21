import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

const PASSWORD = "correct-horse-battery";
const newEmail = () => `e2e_${randomUUID().slice(0, 8)}@test.invoiceflow.local`;

async function register(page: Page, email: string, business = "Playwright Plumbing") {
  await page.goto("/register");
  await page.getByLabel("Your name").fill("Pat Tester");
  await page.getByLabel("Business name").fill(business);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
}

async function signOut(page: Page) {
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);
}

async function login(page: Page, email: string, password = PASSWORD) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test("register -> dashboard -> sign out -> sign in", async ({ page }) => {
  const email = newEmail();
  await register(page, email);
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { name: "Welcome, Playwright Plumbing" })).toBeVisible();

  await signOut(page);
  await login(page, email);
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { name: /Welcome, Playwright Plumbing/ })).toBeVisible();
});

test("signed-out visitors are sent to login and return to where they were going", async ({ page }) => {
  const email = newEmail();
  await register(page, email);
  await signOut(page);

  await page.goto("/customers");
  await expect(page).toHaveURL(/\/login\?next=%2Fcustomers/);
  await login(page, email);
  await expect(page).toHaveURL(/\/customers$/);
});

test("an external next= target is ignored after sign in", async ({ page }) => {
  const email = newEmail();
  await register(page, email);
  await signOut(page);
  await page.goto("/login?next=//evil.example/phish");
  await login(page, email);
  await expect(page).toHaveURL(/\/dashboard$/);
});

test("wrong password shows one generic error", async ({ page }) => {
  const email = newEmail();
  await register(page, email);
  await signOut(page);
  await login(page, email, "wrong-password-1");
  await expect(page.locator("form [role=alert]")).toHaveText("Incorrect email or password.");
  // The email stays; the password never does.
  await expect(page.getByLabel("Email")).toHaveValue(email);
  await expect(page.getByLabel("Password")).toHaveValue("");
  await login(page, "nobody@test.invoiceflow.local", "wrong-password-1");
  await expect(page.locator("form [role=alert]")).toHaveText("Incorrect email or password.");
});

test("registration validates fields and rejects a duplicate email", async ({ page }) => {
  await page.goto("/register");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Enter your name.")).toBeVisible();
  await expect(page.getByText("Enter your business name.")).toBeVisible();
  await expect(page.getByText("Enter a valid email address.")).toBeVisible();

  await page.goto("/register");
  await page.getByLabel("Your name").fill("Keep Me");
  await page.getByLabel("Business name").fill("Keep Me Ltd");
  await page.getByLabel("Email").fill("keep@test.invoiceflow.local");
  await page.getByLabel("Password").fill("short");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Use at least 8 characters.")).toBeVisible();
  await expect(page.getByLabel("Your name")).toHaveValue("Keep Me");
  await expect(page.getByLabel("Business name")).toHaveValue("Keep Me Ltd");
  await expect(page.getByLabel("Email")).toHaveValue("keep@test.invoiceflow.local");
  await expect(page.getByLabel("Password")).toHaveValue("");

  const email = newEmail();
  await register(page, email);
  await expect(page).toHaveURL(/\/dashboard$/);
  await signOut(page);
  await register(page, email);
  await expect(page.locator("form [role=alert]")).toBeVisible();
  await expect(page).toHaveURL(/\/register/);
});

test("signed-in users are redirected away from auth pages", async ({ page }) => {
  await register(page, newEmail());
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/login");
  await expect(page).toHaveURL(/\/dashboard$/);
});

test("forgot password gives the same answer for unknown emails", async ({ page }) => {
  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill("ghost@test.invoiceflow.local");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("status")).toHaveText(/If an account exists/);
});

test("api rejects unauthenticated callers with a JSON envelope", async ({ request }) => {
  const res = await request.get("/api/v1/business");
  expect(res.status()).toBe(401);
  expect(await res.json()).toEqual({ error: { code: "unauthorized", message: "Sign in to continue." } });
});

test("layout fits the viewport without sideways scrolling", async ({ page }) => {
  for (const path of ["/", "/login", "/register"]) {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
  await register(page, newEmail());
  await expect(page).toHaveURL(/\/dashboard$/);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("navigation: bottom bar on phones, sidebar on desktop", async ({ page }, info) => {
  await register(page, newEmail());
  await expect(page).toHaveURL(/\/dashboard$/);
  const mobile = (page.viewportSize()?.width ?? 0) < 768;
  const bottom = page.getByRole("navigation", { name: "Main" }).last();
  await expect(page.getByRole("link", { name: "Create invoice" }).first()).toBeVisible();
  if (mobile) {
    await expect(bottom.getByRole("link", { name: "Dashboard" })).toBeVisible();
    await expect(page.locator("aside")).toBeHidden();
  } else {
    await expect(page.locator("aside").getByRole("link", { name: "Items" })).toBeVisible();
  }
  await expect(page.getByRole("heading", { name: /Welcome/ })).toBeVisible();
  await page.screenshot({ path: `test-results/shell-${info.project.name}.png` });
});
