import { expect, test, type Page } from "@playwright/test";
import { expectNoSidewaysScroll, register } from "./helpers";

async function issue(page: Page, customer: string, price: string) {
  await page.goto("/invoices/new");
  await page.getByLabel("Customer", { exact: true }).selectOption({ label: customer });
  await page.getByRole("button", { name: /^Next/ }).click();
  await page.getByLabel(/Description \(line 1\)/).fill("Work");
  await page.getByLabel("Quantity").fill("1");
  await page.getByLabel("Unit price").fill(price);
  await page.getByRole("button", { name: /^Next/ }).click();
  await page.getByRole("button", { name: "Issue invoice" }).click();
  await expect(page).toHaveURL(/\/invoices\/[0-9a-f-]{36}\?issued=1$/);
}

test.describe("dashboard", () => {
  test("a new business sees zeros and a way to start", async ({ page }) => {
    await register(page);
    await expect(page.getByTestId("metric-invoiced")).toHaveText("$0.00");
    await expect(page.getByTestId("metric-overdue")).toHaveText("$0.00");
    await expect(page.getByLabel("Recent invoices")).toContainText("No invoices yet.");
    await expect(page.getByTestId("period-label")).toContainText("This financial year");
    await page.getByLabel("Recent invoices").getByRole("link", { name: /Create your first invoice/ }).click();
    await expect(page).toHaveURL(/\/invoices\/new$/);
  });

  test("figures follow invoices and payments, and the period selector works", async ({ page }) => {
    await register(page);
    await page.goto("/customers/new");
    await page.getByLabel("Customer name").fill("Dash Customer");
    await page.getByRole("button", { name: "Add customer" }).click();
    await expect(page).toHaveURL(/\/customers\/[0-9a-f-]{36}/);
    await issue(page, "Dash Customer", "200");
    await issue(page, "Dash Customer", "100");

    // pay $50 on the second invoice
    await page.getByRole("button", { name: "Record payment" }).click();
    await page.getByRole("dialog").getByLabel("Amount").fill("50");
    await page.getByRole("dialog").getByRole("button", { name: "Record payment" }).click();
    await expect(page.getByLabel("Payment history").locator("li")).toHaveCount(1);

    await page.goto("/dashboard");
    await expect(page.getByTestId("metric-invoiced")).toHaveText("$300.00");
    await expect(page.getByTestId("metric-received")).toHaveText("$50.00");
    await expect(page.getByTestId("metric-outstanding")).toHaveText("$250.00");
    await expect(page.getByTestId("metric-overdue")).toHaveText("$0.00");
    const recent = page.getByLabel("Recent invoices").locator("li");
    await expect(recent).toHaveCount(2);
    await expect(recent.first()).toContainText("INV-000002");
    await expectNoSidewaysScroll(page, "dashboard");

    // Period selector: every option loads and keeps outstanding as-of-today; a month with
    // this invoice date still shows it; the label reflects the choice.
    for (const [value, label] of [["month", "This month"], ["last12", "Last 12 months"], ["last_fy", "Last financial year"], ["all", "All time"]] as const) {
      await page.getByLabel("Period").selectOption(value);
      await page.getByRole("button", { name: "Update" }).click();
      await expect(page).toHaveURL(new RegExp(`period=${value}`));
      await expect(page.getByTestId("period-label")).toContainText(label);
      await expect(page.getByTestId("metric-outstanding")).toHaveText("$250.00");
    }
    await expect(page.getByTestId("metric-invoiced")).toHaveText("$300.00"); // all time
    await page.goto("/dashboard?period=last_fy");
    await expect(page.getByTestId("metric-invoiced")).toHaveText("$0.00"); // nothing was issued last financial year
    await expect(page.getByTestId("metric-outstanding")).toHaveText("$250.00");
  });
});
