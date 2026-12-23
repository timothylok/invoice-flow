import { expect, test, type Page } from "@playwright/test";
import { expectNoSidewaysScroll, register } from "./helpers";

/** Registers and issues a $200.00 invoice (non-GST). */
async function issuedInvoice(page: Page) {
  await register(page);
  await page.goto("/customers/new");
  await page.getByLabel("Customer name").fill("Payer Customer");
  await page.getByRole("button", { name: "Add customer" }).click();
  await expect(page).toHaveURL(/\/customers\/[0-9a-f-]{36}/);
  await page.goto("/invoices/new");
  await page.getByLabel("Customer", { exact: true }).selectOption({ label: "Payer Customer" });
  await page.getByRole("button", { name: /^Next/ }).click();
  await page.getByLabel(/Description \(line 1\)/).fill("Work");
  await page.getByLabel("Quantity").fill("1");
  await page.getByLabel("Unit price").fill("200");
  await page.getByRole("button", { name: /^Next/ }).click();
  await page.getByRole("button", { name: "Issue invoice" }).click();
  await expect(page).toHaveURL(/\/invoices\/[0-9a-f-]{36}\?issued=1$/);
}

const payments = (page: Page) => page.getByLabel("Payment history").locator("li");

test.describe("payments", () => {
  test("partial then full payment, double-click records once, and overpaying is refused", async ({ page }) => {
    await issuedInvoice(page);
    await expect(page.getByLabel("Payment history")).toContainText("No payments recorded.");

    await page.getByRole("button", { name: "Record payment" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel("Amount")).toHaveValue("200.00"); // pre-filled with the balance
    await expectNoSidewaysScroll(page, "payment dialog");

    // More than the balance is explained and nothing is recorded.
    await dialog.getByLabel("Amount").fill("250");
    await dialog.getByRole("button", { name: "Record payment" }).click();
    await expect(dialog.getByRole("alert")).toContainText("more than the $200.00 outstanding");
    await dialog.getByLabel("Amount").fill("abc");
    await dialog.getByRole("button", { name: "Record payment" }).click();
    await expect(dialog.getByRole("alert")).toContainText("Enter an amount like 150");

    // A double-click on a valid payment still records exactly one.
    await dialog.getByLabel("Amount").fill("75.50");
    await dialog.getByLabel("Reference (optional)").fill("Bank ref 42");
    await dialog.getByRole("button", { name: "Record payment" }).dblclick();
    await expect(dialog).toHaveCount(0);
    await expect(payments(page)).toHaveCount(1);
    await expect(payments(page).first()).toContainText("$75.50");
    await expect(payments(page).first()).toContainText("Bank ref 42");
    await expect(page.getByText("Partially paid", { exact: true }).first()).toBeVisible();
    await expect(page.getByLabel("Totals")).toContainText("Outstanding");
    await expect(page.getByLabel("Totals")).toContainText("$124.50");
    // Once a payment exists the invoice can no longer be cancelled.
    await expect(page.getByRole("button", { name: "Cancel invoice" })).toHaveCount(0);

    // Pay the rest: the balance is pre-filled, status becomes Paid and the button goes away.
    await page.getByRole("button", { name: "Record payment" }).click();
    await expect(page.getByRole("dialog").getByLabel("Amount")).toHaveValue("124.50");
    await page.getByRole("dialog").getByLabel("Method").selectOption("cash");
    await page.getByRole("dialog").getByRole("button", { name: "Record payment" }).click();
    await expect(payments(page)).toHaveCount(2);
    await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Record payment" })).toHaveCount(0);
    await page.reload();
    await expect(payments(page)).toHaveCount(2);
    await expectNoSidewaysScroll(page, "paid invoice detail");

    await page.goto("/invoices");
    await expect(page.locator("ul[aria-label=Invoices] > li:visible, tbody tr:visible").first()).toContainText("Paid");
  });

  test("a mistaken payment can be reversed once, stays in the history, and the invoice can then be cancelled", async ({ page }) => {
    await issuedInvoice(page);
    await page.getByRole("button", { name: "Record payment" }).click();
    await page.getByRole("dialog").getByLabel("Amount").fill("80");
    await page.getByRole("dialog").getByRole("button", { name: "Record payment" }).click();
    await expect(payments(page)).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Cancel invoice" })).toHaveCount(0);

    // Reverse it, with a reason. A double-click still reverses exactly once.
    await page.getByRole("button", { name: "Reverse payment of $80.00" }).click();
    const dialog = page.getByRole("dialog");
    await expectNoSidewaysScroll(page, "reverse dialog");
    await dialog.getByLabel("Reason (optional)").fill("Paid the wrong invoice");
    await dialog.getByRole("button", { name: "Reverse payment" }).dblclick();
    await expect(dialog).toHaveCount(0);

    await expect(payments(page)).toHaveCount(1); // the row stays
    await expect(payments(page).first()).toContainText("Reversed");
    await expect(payments(page).first()).toContainText("Paid the wrong invoice");
    await expect(page.getByRole("button", { name: /^Reverse payment of/ })).toHaveCount(0);
    await expect(page.getByLabel("Totals")).toContainText("$200.00"); // balance is back to the full amount
    await expect(page.getByText("Partially paid", { exact: true })).toHaveCount(0);
    await page.reload();
    await expect(payments(page).first()).toContainText("Reversed");
    await expectNoSidewaysScroll(page, "invoice with a reversed payment");

    // No live payments left: it can be paid again, or cancelled.
    await expect(page.getByRole("button", { name: "Record payment" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Cancel invoice" })).toBeVisible();
  });
});
