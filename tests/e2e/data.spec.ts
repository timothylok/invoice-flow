import { expect, test } from "@playwright/test";
import { TINY_PNG, expectNoSidewaysScroll, register } from "./helpers";

test.describe("business settings", () => {
  test("saves details, enforces the GST number, and persists after reload", async ({ page }) => {
    await register(page);
    await page.goto("/settings/business");

    await page.getByLabel("Business name").fill("Pat's Plumbing Ltd");
    await page.getByLabel("Phone").fill("021 555 0100");
    await page.getByLabel("Website").fill("pats.example.co.nz");
    await page.getByLabel("Address").fill("12 Harbour Rd\nTauranga");

    await page.getByLabel("I'm registered for GST").check();
    await page.getByRole("button", { name: "Save business details" }).click();
    await expect(page.getByText("Enter your GST number to be GST registered.")).toBeVisible();
    // A validation error must not wipe what the user typed.
    await expect(page.getByLabel("Business name")).toHaveValue("Pat's Plumbing Ltd");
    await expect(page.getByLabel("Phone")).toHaveValue("021 555 0100");
    await expect(page.getByLabel("Address")).toHaveValue("12 Harbour Rd\nTauranga");

    await page.getByLabel("GST number").fill("12");
    await page.getByRole("button", { name: "Save business details" }).click();
    await expect(page.getByText("Enter your 8 or 9 digit GST number.")).toBeVisible();

    await page.getByLabel("GST number").fill("123-456-789");
    await page.getByRole("button", { name: "Save business details" }).click();
    await expect(page.getByRole("status")).toHaveText("Business details saved.");

    await page.reload();
    await expect(page.getByLabel("Business name")).toHaveValue("Pat's Plumbing Ltd");
    await expect(page.getByLabel("Website")).toHaveValue("https://pats.example.co.nz");
    await expect(page.getByLabel("GST number")).toHaveValue("123-456-789");
    await expect(page.getByLabel("Address")).toHaveValue("12 Harbour Rd\nTauranga");

    // Un-registering hides and clears the number.
    await page.getByLabel("I'm registered for GST").uncheck();
    await expect(page.getByLabel("GST number")).toHaveCount(0);
    await page.getByRole("button", { name: "Save business details" }).click();
    await expect(page.getByRole("status")).toHaveText("Business details saved.");
    await page.reload();
    await expect(page.getByLabel("I'm registered for GST")).not.toBeChecked();
  });

  test("saves invoicing settings and validates them", async ({ page }) => {
    await register(page);
    await page.goto("/settings/invoicing");

    await page.getByLabel("GST rate (%)").fill("abc");
    await page.getByLabel("Default payment terms (days)").fill("-3");
    await page.getByLabel("Invoice number prefix").fill("<script>");
    await page.getByRole("button", { name: "Save invoicing settings" }).click();
    await expect(page.getByText("Enter a rate between 0 and 100, like 15.")).toBeVisible();
    await expect(page.getByText("Terms cannot be negative.")).toBeVisible();
    await expect(page.getByText("Use letters, numbers, - _ or / only.")).toBeVisible();
    await expect(page.getByLabel("Invoice number prefix")).toHaveValue("<script>");

    await page.getByLabel("GST rate (%)").fill("15");
    await page.getByLabel("Default payment terms (days)").fill("30");
    await page.getByLabel("Invoice number prefix").fill("PAT-");
    await page.getByLabel("Bank account name").fill("Pat's Plumbing");
    await page.getByLabel("Bank account number").fill("12-3456-1234567-00");
    await page.getByLabel("Payment instructions").fill("Pay by bank transfer.");
    await page.getByRole("button", { name: "Save invoicing settings" }).click();
    await expect(page.getByRole("status")).toHaveText("Invoicing settings saved.");

    await page.reload();
    await expect(page.getByLabel("Invoice number prefix")).toHaveValue("PAT-");
    await expect(page.getByLabel("Default payment terms (days)")).toHaveValue("30");
    await expect(page.getByLabel("Bank account number")).toHaveValue("12-3456-1234567-00");
  });

  test("logo upload accepts a real image and rejects fakes and oversize files", async ({ page }) => {
    await register(page);
    await page.goto("/settings/business");
    const file = page.getByLabel("Logo file");
    const upload = page.getByRole("button", { name: "Upload" });

    await file.setInputFiles({ name: "evil.png", mimeType: "image/png", buffer: Buffer.from("<svg onload=alert(1)>") });
    await upload.click();
    await expect(page.getByRole("alert").filter({ hasText: "PNG, JPEG or WebP" })).toBeVisible();

    const big = Buffer.concat([TINY_PNG, Buffer.alloc(1_100_000)]);
    await file.setInputFiles({ name: "big.png", mimeType: "image/png", buffer: big });
    await upload.click();
    await expect(page.getByRole("alert").filter({ hasText: "over 1 MB" })).toBeVisible();

    await file.setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: TINY_PNG });
    await upload.click();
    await expect(page.getByRole("status")).toHaveText("Logo updated.");
    const img = page.getByAltText("Your business logo");
    await expect(img).toBeVisible();
    // A signed storage URL that really serves an image.
    const res = await page.request.get((await img.getAttribute("src"))!);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("image/png");

    await page.getByRole("button", { name: "Remove logo" }).click();
    await expect(page.getByRole("status")).toHaveText("Logo removed.");
    await expect(page.getByAltText("Your business logo")).toHaveCount(0);
  });
});

test.describe("customers", () => {
  test("add, search, edit, archive and restore", async ({ page }) => {
    await register(page);
    await page.goto("/customers");
    await expect(page.getByText("No customers yet")).toBeVisible();

    await page.getByRole("link", { name: /Add your first customer/ }).click();
    await page.getByRole("button", { name: "Add customer" }).click();
    await expect(page.getByText("Enter the customer's name.")).toBeVisible();

    await page.getByLabel("Company name").fill("Ngata Holdings");
    await page.getByRole("button", { name: "Add customer" }).click();
    await expect(page.getByLabel("Company name")).toHaveValue("Ngata Holdings");

    await page.getByLabel("Customer name").fill("Hine Ngata");
    await page.getByLabel("Company name").fill("Ngata Holdings");
    await page.getByLabel("Email").fill("accounts@ngata.example");
    await page.getByRole("button", { name: "Add customer" }).click();
    await expect(page).toHaveURL(/\/customers\/[0-9a-f-]{36}\?created=1$/);
    await expect(page.getByRole("heading", { name: "Hine Ngata" })).toBeVisible();
    await expect(page.getByText("No invoices for this customer yet.")).toBeVisible();

    await page.goto("/customers");
    await expect(page.getByRole("link", { name: /Hine Ngata/ })).toBeVisible();
    await page.getByLabel("Search customers").fill("holdings");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByRole("link", { name: /Hine Ngata/ })).toBeVisible();
    await page.getByLabel("Search customers").fill("nobody-matches");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByText("No customers match your search")).toBeVisible();

    await page.goto("/customers");
    await page.getByRole("link", { name: /Hine Ngata/ }).click();
    await page.getByLabel("Phone").fill("09 123 4567");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Customer saved." })).toBeVisible();

    await page.getByRole("button", { name: "Archive customer" }).click();
    await expect(page).toHaveURL(/\/customers$/);
    await expect(page.getByText("No customers yet")).toBeVisible();

    await page.getByRole("link", { name: "Show archived customers" }).click();
    await expect(page.getByText("Archived", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: /Hine Ngata/ }).click();
    await page.getByRole("button", { name: "Restore customer" }).click();
    // The action redirects back to the customer once it has completed; don't navigate away before then.
    await expect(page).toHaveURL(/\/customers\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("button", { name: "Archive customer" })).toBeVisible();
    await page.goto("/customers");
    await expect(page.getByRole("link", { name: /Hine Ngata/ })).toBeVisible();
  });

  test("another user cannot open your customer", async ({ page, browser }) => {
    await register(page);
    await page.goto("/customers/new");
    await page.getByLabel("Customer name").fill("Private Customer");
    await page.getByRole("button", { name: "Add customer" }).click();
    await expect(page).toHaveURL(/\/customers\/[0-9a-f-]{36}/);
    const url = page.url().split("?")[0];

    const other = await browser.newContext({ baseURL: new URL(url).origin });
    const otherPage = await other.newPage();
    await register(otherPage);
    await otherPage.goto(url);
    await expect(otherPage.getByText("This page could not be found")).toBeVisible();
    await expect(otherPage.getByText("Private Customer")).toHaveCount(0);
    await other.close();
  });
});

test.describe("items", () => {
  test("add with a decimal price, validate, edit and deactivate", async ({ page }) => {
    await register(page);
    await page.goto("/items");
    await expect(page.getByText("No saved items yet")).toBeVisible();

    await page.getByRole("link", { name: /Add item/ }).first().click();
    await page.getByLabel("Item name").fill("Consulting");
    await page.getByLabel(/Unit price/).fill("12.345");
    await page.getByRole("button", { name: "Add item" }).click();
    await expect(page.getByText("Enter a price like 150 or 150.00.")).toBeVisible();
    await expect(page.getByLabel("Item name")).toHaveValue("Consulting");
    await expect(page.getByLabel(/Unit price/)).toHaveValue("12.345");

    await page.getByLabel(/Unit price/).fill("$1,150.50");
    await page.getByLabel("Unit", { exact: true }).selectOption("hour");
    await page.getByRole("button", { name: "Add item" }).click();
    await expect(page).toHaveURL(/\/items\?added=1$/);
    await expect(page.getByRole("link", { name: /Consulting/ })).toContainText("$1,150.50");
    await expect(page.getByRole("link", { name: /Consulting/ })).toContainText("per hour");

    await page.getByRole("link", { name: /Consulting/ }).click();
    await expect(page.getByLabel(/Unit price/)).toHaveValue("1150.50");
    await page.getByLabel(/Unit price/).fill("160");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Item saved." })).toBeVisible();
    // Wait for the refreshed server values (typed "160" becomes "160.00") so the form's post-save
    // reset can't land after the next interaction.
    await expect(page.getByLabel(/Unit price/)).toHaveValue("160.00");

    await page.getByLabel("Active").uncheck();
    // "Item saved." is already on screen from the first save, so wait for the server response itself.
    const saved = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/items/"));
    await page.getByRole("button", { name: "Save changes" }).click();
    await saved;
    await expect(page.getByLabel("Active")).not.toBeChecked();
    await page.goto("/items");
    await expect(page.getByText("No saved items yet")).toBeVisible();
    await page.getByRole("link", { name: "Show inactive items" }).click();
    await expect(page.getByRole("link", { name: /Consulting/ })).toContainText("$160.00");
    await expect(page.getByRole("link", { name: /Consulting/ })).toContainText("inactive");
  });
});

test("data pages fit the viewport", async ({ page }) => {
  await register(page);
  for (const path of ["/customers", "/customers/new", "/items", "/items/new", "/settings/business", "/settings/invoicing"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoSidewaysScroll(page, path);
  }
});
