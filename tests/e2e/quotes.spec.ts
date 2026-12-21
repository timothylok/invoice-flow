import { expect, test, type Page } from "@playwright/test";
import { expectNoSidewaysScroll, register } from "./helpers";

async function customer(page: Page, name = "Tāne Customer") {
  await page.goto("/customers/new");
  await page.getByLabel("Customer name").fill(name);
  await page.getByLabel("Email").fill("tane@customer.example");
  await page.getByRole("button", { name: "Add customer" }).click();
  await expect(page).toHaveURL(/\/customers\/[0-9a-f-]{36}/);
}

/** Fills the quote editor and finalises it. Returns the quote id. */
async function finalisedQuote(page: Page, kind: "Quote" | "Estimate" = "Quote") {
  await page.goto("/quotes/new");
  await page.getByLabel("Customer", { exact: true }).selectOption({ label: "Tāne Customer" });
  await page.getByRole("radio", { name: new RegExp(`^${kind}`) }).check();
  await expect(page.getByLabel("Valid until")).not.toHaveValue("");
  await page.getByRole("button", { name: /^Next/ }).click();
  await page.getByLabel(/Description \(line 1\)/).fill("Replace hot water cylinder");
  await page.getByLabel("Quantity").fill("1");
  await page.getByLabel("Unit price").fill("1850");
  await expect(page.getByLabel(/Payment instructions/)).toHaveCount(0);
  await page.getByRole("button", { name: /^Next/ }).click();
  await expectNoSidewaysScroll(page, "quote review");
  await page.getByRole("button", { name: `Finalise ${kind.toLowerCase()}` }).click();
  await expect(page).toHaveURL(/\/quotes\/[0-9a-f-]{36}\?issued=1$/);
  return page.url().match(/quotes\/([0-9a-f-]{36})/)![1];
}

test.describe("quotes", () => {
  test("quote → send → accept → invoice, with double-clicks creating one of each", async ({ page }) => {
    await register(page);
    await customer(page);

    // Reachable from the invoices list on every width (mobile bar has no Quotes item).
    await page.goto("/invoices");
    await page.getByRole("navigation", { name: "Documents" }).getByRole("link", { name: "Quotes" }).click();
    await expect(page).toHaveURL(/\/quotes$/);
    await expect(page.getByText("No quotes yet")).toBeVisible();

    const id = await finalisedQuote(page);
    await expect(page.getByRole("heading", { name: /^QU-\d{6}$/ })).toBeVisible();
    await expect(page.getByText("Ready to send", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Totals")).toContainText("$1,850.00");
    await expect(page.getByText(/fixed price for the work described/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Edit draft" })).toHaveCount(0);
    await expectNoSidewaysScroll(page, "quote detail");

    const pdf = await page.request.get(`/api/v1/quotes/${id}/pdf`);
    expect(pdf.status()).toBe(200);
    expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");

    // Send (mock provider): double-click on confirm sends once.
    await page.getByRole("button", { name: "Send by email" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel("Send to")).toHaveValue("tane@customer.example");
    await dialog.getByRole("button", { name: "Review" }).click();
    await expect(dialog).toContainText("$1,850.00 total");
    await dialog.getByRole("button", { name: "Send quote" }).dblclick();
    await expect(dialog.getByRole("status")).toContainText("Handed to the email service");
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(page.getByLabel("Email history").locator("li")).toHaveCount(1);
    await expect(page.getByText("Sent", { exact: true }).first()).toBeVisible();

    // Accept, then convert with a double-click: one draft invoice.
    await page.getByRole("button", { name: "Accepted" }).click();
    await expect(page).toHaveURL(/accepted=1/);
    await expect(page.getByText("Accepted", { exact: true }).first()).toBeVisible();
    await page.getByRole("button", { name: "Create invoice" }).dblclick();
    await expect(page).toHaveURL(/\/invoices\/[0-9a-f-]{36}\?from_quote=1$/);
    const invoiceId = page.url().match(/invoices\/([0-9a-f-]{36})/)![1];
    await expect(page.getByRole("status")).toContainText("created from the accepted quote");
    await expect(page.getByRole("heading", { name: "Draft invoice" })).toBeVisible();
    await expect(page.getByLabel("Totals")).toContainText("$1,850.00");

    await page.goto(`/quotes/${id}`);
    await expect(page.getByText("Invoiced", { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "View invoice" })).toHaveAttribute("href", `/invoices/${invoiceId}`);
    await expect(page.getByRole("button", { name: "Create invoice" })).toHaveCount(0);

    await page.goto("/invoices");
    await expect(page.locator("ul[aria-label=Invoices] > li:visible, tbody tr:visible")).toHaveCount(1);
  });

  test("estimate: decline, copy to a new draft, and draft-only edit/delete", async ({ page }) => {
    await register(page);
    await customer(page);
    const id = await finalisedQuote(page, "Estimate");
    await expect(page.getByText(/not a fixed price/)).toBeVisible();

    await page.getByRole("button", { name: "Declined" }).click();
    await page.getByRole("button", { name: "Yes, declined" }).click();
    await expect(page).toHaveURL(/declined=1/);
    await expect(page.getByText("Declined", { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Create invoice" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Send by email" })).toHaveCount(0);

    await page.getByRole("button", { name: "Copy to new estimate" }).click();
    await expect(page).toHaveURL(/\/quotes\/[0-9a-f-]{36}\/edit$/);
    expect(page.url()).not.toContain(id);
    await expect(page.getByRole("radio", { name: /^Estimate/ })).toBeChecked();
    await page.getByRole("button", { name: /^Next/ }).click();
    await expect(page.getByLabel(/Description \(line 1\)/)).toHaveValue("Replace hot water cylinder");
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page).toHaveURL(/\?saved=1$/);
    await expect(page.getByRole("heading", { name: "Draft estimate" })).toBeVisible();

    await page.getByRole("button", { name: "Delete draft" }).click();
    await page.getByRole("button", { name: "Yes, delete draft" }).click();
    await expect(page).toHaveURL(/\/quotes\?deleted=1$/);
    await expect(page.locator("ul[aria-label=Quotes] > li:visible, tbody tr:visible")).toHaveCount(1);
    await expectNoSidewaysScroll(page, "quote list");
  });

  test("editor validation keeps the user on the right step", async ({ page }) => {
    await register(page);
    await customer(page);
    await page.goto("/quotes/new");
    await page.getByLabel("Customer", { exact: true }).selectOption({ label: "Tāne Customer" });
    await page.getByLabel("Valid until").fill("2000-01-01");
    await page.getByRole("button", { name: /^Next/ }).click();
    await expect(page.getByText("The expiry date can't be before the quote date.")).toBeVisible();
  });
});
