import { expect, test, type Page } from "@playwright/test";
import { expectNoSidewaysScroll, register } from "./helpers";

/** Registers and issues a $200.00 invoice (non-GST). */
async function issuedInvoice(page: Page) {
  await register(page);
  await page.goto("/customers/new");
  await page.getByLabel("Customer name").fill("Credit Customer");
  await page.getByRole("button", { name: "Add customer" }).click();
  await expect(page).toHaveURL(/\/customers\/[0-9a-f-]{36}/);
  await page.goto("/invoices/new");
  await page.getByLabel("Customer", { exact: true }).selectOption({ label: "Credit Customer" });
  await page.getByRole("button", { name: /^Next/ }).click();
  await page.getByLabel(/Description \(line 1\)/).fill("Work");
  await page.getByLabel("Quantity").fill("1");
  await page.getByLabel("Unit price").fill("200");
  await page.getByRole("button", { name: /^Next/ }).click();
  await page.getByRole("button", { name: "Issue invoice" }).click();
  await expect(page).toHaveURL(/\/invoices\/[0-9a-f-]{36}\?issued=1$/);
}

const notes = (page: Page) => page.getByLabel("Credit notes").locator("li");

test.describe("credit notes", () => {
  test("credit part of an invoice, then the rest: numbered, previewed, issued once, balance and status follow", async ({ page }) => {
    await issuedInvoice(page);
    await expect(page.getByLabel("Credit notes")).toHaveCount(0);

    // Reason is required; a credit larger than the invoice is explained and nothing is issued.
    await page.getByRole("button", { name: "Credit note" }).click();
    const dialog = page.getByRole("dialog");
    await expectNoSidewaysScroll(page, "credit note dialog");
    await dialog.getByRole("button", { name: "Issue credit note" }).click();
    await expect(dialog.getByRole("alert")).toContainText("Describe what changed.");
    await dialog.getByLabel("Choose lines or enter an amount").check();
    await dialog.getByLabel("Or another amount: description").fill("Too much");
    await dialog.getByLabel("Amount", { exact: true }).fill("250");
    await dialog.getByLabel("Reason (printed on the credit note)").fill("Test");
    await dialog.getByRole("button", { name: "Issue credit note" }).click();
    await expect(dialog.getByRole("alert").first()).toContainText("more than the $200.00");
    await expect(notes(page)).toHaveCount(0);

    // A real partial credit, with a live preview. A double-click still issues exactly one.
    await dialog.getByLabel("Or another amount: description").fill("Goodwill price reduction");
    await dialog.getByLabel("Amount", { exact: true }).fill("50");
    await dialog.getByLabel("Reason (printed on the credit note)").fill("Agreed a price reduction");
    await expect(dialog.getByLabel("Credit preview")).toContainText("$50.00");
    await dialog.getByRole("button", { name: "Issue credit note" }).dblclick();
    await expect(dialog).toHaveCount(0);

    await expect(notes(page)).toHaveCount(1);
    await expect(notes(page).first()).toContainText("CN-000001");
    await expect(notes(page).first()).toContainText("Agreed a price reduction");
    await expect(notes(page).first()).toContainText("-$50.00");
    await expect(page.getByLabel("Totals")).toContainText("Credited");
    await expect(page.getByLabel("Totals")).toContainText("$150.00"); // outstanding
    await expect(page.getByRole("button", { name: "Cancel invoice" })).toHaveCount(0); // a credited invoice can't be cancelled
    await page.reload();
    await expect(notes(page)).toHaveCount(1);
    await expectNoSidewaysScroll(page, "invoice with a credit note");

    // The credit note PDF is served.
    const href = await notes(page).first().getByRole("link", { name: "Download" }).getAttribute("href");
    const pdf = await page.request.get(href!);
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()["content-type"]).toBe("application/pdf");

    // Credit everything that is left: the invoice becomes Credited and nothing more can be done to it.
    await page.getByRole("button", { name: "Credit note" }).click();
    await expect(page.getByRole("dialog").getByText("$150.00 excl. GST")).toBeVisible();
    await page.getByRole("dialog").getByLabel("Reason (printed on the credit note)").fill("Cancelled the job");
    await page.getByRole("dialog").getByRole("button", { name: "Issue credit note" }).click();
    await expect(notes(page)).toHaveCount(2);
    await expect(notes(page).nth(1)).toContainText("CN-000002");
    await expect(page.getByText("Credited", { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Credit note" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Record payment" })).toHaveCount(0);

    await page.goto("/invoices");
    await expect(page.locator("ul[aria-label=Invoices] > li:visible, tbody tr:visible").first()).toContainText("Credited");
  });
});
