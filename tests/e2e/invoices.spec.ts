import { expect, test, type Page } from "@playwright/test";
import { expectNoSidewaysScroll, register } from "./helpers";

async function addCustomer(page: Page, name: string, email = `${name.split(" ")[0].toLowerCase()}@customer.example`) {
  await page.goto("/customers/new");
  await page.getByLabel("Customer name").fill(name);
  if (email) await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Add customer" }).click();
  await expect(page).toHaveURL(/\/customers\/[0-9a-f-]{36}/);
}

async function setGst(page: Page) {
  await page.goto("/settings/business");
  await page.getByLabel("I'm registered for GST").check();
  await page.getByLabel("GST number").fill("123-456-789");
  await page.getByRole("button", { name: "Save business details" }).click();
  await expect(page.getByRole("status")).toHaveText("Business details saved.");
}

/** Invoice rows in whichever list is visible at this width (cards on phones, table on desktop). */
const rows = (page: Page) => page.locator("ul[aria-label=Invoices] > li:visible, tbody tr:visible");

const next = (page: Page) => page.getByRole("button", { name: /^Next/ });

test.describe("invoices", () => {
  test("create, review totals, issue, and cancel an invoice (GST registered)", async ({ page }) => {
    await register(page);
    await setGst(page);
    await addCustomer(page, "Hine Ngata");

    await page.goto("/invoices");
    await expect(page.getByText("No invoices yet")).toBeVisible();
    await page.getByRole("link", { name: /Create your first invoice/ }).click();

    // Step 1: customer + dates. Next is blocked until a customer is chosen.
    await next(page).click();
    await expect(page.getByRole("alert").filter({ hasText: "Choose a customer." }).first()).toBeVisible();
    await page.getByLabel("Customer", { exact: true }).selectOption({ label: "Hine Ngata" });
    await next(page).click();

    // Step 2: lines. Bad input is explained and nothing is lost.
    await page.getByLabel(/Description \(line 1\)/).fill("Site visit");
    await page.getByLabel("Quantity").fill("2.5");
    await page.getByLabel("Unit price").fill("abc");
    await next(page).click();
    await expect(page.getByText("Enter a price like 150 or 150.00.")).toBeVisible();
    await expect(page.getByLabel(/Description \(line 1\)/)).toHaveValue("Site visit");

    await page.getByLabel("Unit price").fill("100");
    await expect(page.getByTestId("total-total")).toHaveText("$287.50"); // 250.00 + 15% GST
    await page.getByLabel("Discount (%)").fill("10");
    await expect(page.getByTestId("total-total")).toHaveText("$258.75"); // 225.00 + 33.75
    await next(page).click();

    // Step 3: review, then issue.
    await expect(page.getByText("Site visit")).toBeVisible();
    await expect(page.getByTestId("total-total")).toHaveText("$258.75");
    await page.getByRole("button", { name: "Issue invoice" }).click();

    await expect(page).toHaveURL(/\/invoices\/[0-9a-f-]{36}\?issued=1$/);
    await expect(page.getByRole("status")).toHaveText("Invoice issued.");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("INV-000001");
    await expect(page.getByText("Issued", { exact: true }).first()).toBeVisible();
    await expect(page.getByLabel("Totals")).toContainText("$258.75");
    await expect(page.getByLabel("Totals")).toContainText("GST 15%");
    await expect(page.getByRole("link", { name: "Edit draft" })).toHaveCount(0);
    await expectNoSidewaysScroll(page, "invoice detail");

    // Issued invoices cannot be opened for editing.
    const id = page.url().match(/invoices\/([0-9a-f-]{36})/)![1];
    await page.goto(`/invoices/${id}/edit`);
    await expect(page).toHaveURL(new RegExp(`/invoices/${id}$`));

    // List shows it.
    await page.goto("/invoices");
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText("INV-000001");
    await expect(rows(page).first()).toContainText("$258.75");
    await expectNoSidewaysScroll(page, "invoice list");

    // Cancel needs a second click.
    await page.goto(`/invoices/${id}`);
    await page.getByRole("button", { name: "Cancel invoice" }).click();
    await expect(page.getByText("Its number stays used")).toBeVisible();
    await page.getByRole("button", { name: "Keep it" }).click();
    await expect(page.getByText("Its number stays used")).toHaveCount(0);
    await page.getByRole("button", { name: "Cancel invoice" }).click();
    await page.getByRole("button", { name: "Yes, cancel invoice" }).click();
    await expect(page.getByRole("status")).toHaveText("Invoice cancelled.");
    await expect(page.getByText("Cancelled", { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Cancel invoice" })).toHaveCount(0);
  });

  test("a non-GST business shows no GST, and drafts can be edited, kept, and deleted", async ({ page }) => {
    await register(page);
    await addCustomer(page, "Wiremu Pene");
    await page.goto("/invoices/new");
    await page.getByLabel("Customer", { exact: true }).selectOption({ label: "Wiremu Pene" });
    await next(page).click();
    await page.getByLabel(/Description \(line 1\)/).fill("Fence repair");
    await page.getByLabel("Unit price").fill("80");
    await expect(page.getByLabel("Totals")).not.toContainText("GST");
    await expect(page.getByTestId("total-total")).toHaveText("$80.00");
    await page.getByRole("button", { name: "Save draft" }).click();

    await expect(page).toHaveURL(/\/invoices\/[0-9a-f-]{36}\?saved=1$/);
    await expect(page.getByRole("status")).toHaveText("Draft saved.");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Draft invoice");
    const id = page.url().match(/invoices\/([0-9a-f-]{36})/)![1];

    // Edit: values are loaded, changes persist, and still the same invoice.
    await page.getByRole("link", { name: "Edit draft" }).click();
    await next(page).click();
    await expect(page.getByLabel(/Description \(line 1\)/)).toHaveValue("Fence repair");
    await expect(page.getByLabel("Unit price")).toHaveValue("80.00");
    await page.getByLabel("Unit price").fill("95.5");
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page).toHaveURL(new RegExp(`/invoices/${id}\\?saved=1$`));
    await expect(page.getByLabel("Totals")).toContainText("$95.50");

    // Only one draft exists (editing didn't duplicate it).
    await page.goto("/invoices");
    await expect(rows(page)).toHaveCount(1); // editing updated the draft, it didn't create a second one
    await expect(rows(page).first()).toContainText("Wiremu Pene");
    await expect(rows(page).first()).toContainText("$95.50");

    // Delete needs a confirm.
    await page.goto(`/invoices/${id}`);
    await page.getByRole("button", { name: "Delete draft" }).click();
    await page.getByRole("button", { name: "Yes, delete draft" }).click();
    await expect(page).toHaveURL(/\/invoices\?deleted=1$/);
    await expect(page.getByRole("status")).toHaveText("Draft deleted.");
    await expect(page.getByText("No invoices yet")).toBeVisible();
    await page.goto(`/invoices/${id}`);
    await expect(page.getByText("This page could not be found")).toBeVisible();
  });

  test("warns when issuing over $1,000 to a customer with no contact details, and filters/search the list", async ({ page }) => {
    await register(page);
    await addCustomer(page, "No Contact Person", "");
    await addCustomer(page, "Big Spender");

    // Over $1,000 + no identifier: warning shown, but issuing is still allowed.
    await page.goto("/invoices/new");
    await page.getByLabel("Customer", { exact: true }).selectOption({ label: "No Contact Person" });
    await next(page).click();
    await page.getByLabel(/Description \(line 1\)/).fill("Big job");
    await page.getByLabel("Unit price").fill("1000.01");
    await next(page).click();
    await expect(page.getByRole("note")).toContainText("No Contact Person has none saved");
    await page.getByRole("button", { name: "Issue invoice" }).click();
    await expect(page.getByRole("status")).toHaveText("Invoice issued.");

    // A customer with an email on file: no warning, even over $1,000.
    await page.goto("/invoices/new");
    await page.getByLabel("Customer", { exact: true }).selectOption({ label: "Big Spender" });
    await next(page).click();
    await page.getByLabel(/Description \(line 1\)/).fill("Fine job");
    await page.getByLabel("Unit price").fill("1500");
    await next(page).click();
    await expect(page.getByRole("note")).toHaveCount(0);
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByRole("status")).toHaveText("Draft saved.");

    await page.goto("/invoices?status=draft");
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText("Big Spender");
    await page.goto("/invoices?q=contact");
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText("No Contact Person");
    await page.goto("/invoices?status=issued");
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText("No Contact Person");
    await page.goto("/invoices?q=zzzz");
    await expect(page.getByText("No invoices match")).toBeVisible();
    await page.goto("/invoices?status=bogus&sort=bogus");
    await expect(page.getByRole("heading", { level: 1, name: "Invoices" })).toBeVisible();
  });

  test("another user cannot open, edit or see an invoice", async ({ page, browser }) => {
    await register(page);
    await addCustomer(page, "Private Customer");
    await page.goto("/invoices/new");
    await page.getByLabel("Customer", { exact: true }).selectOption({ label: "Private Customer" });
    await next(page).click();
    await page.getByLabel(/Description \(line 1\)/).fill("Secret work");
    await page.getByLabel("Unit price").fill("10");
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page).toHaveURL(/\/invoices\/[0-9a-f-]{36}/);
    const id = page.url().match(/invoices\/([0-9a-f-]{36})/)![1];

    const other = await browser.newContext({ baseURL: test.info().project.use.baseURL });
    const p2 = await other.newPage();
    await register(p2);
    await p2.goto(`/invoices/${id}`);
    await expect(p2.getByText("This page could not be found")).toBeVisible();
    await expect(p2.getByText("Secret work")).toHaveCount(0);
    await p2.goto(`/invoices/${id}/edit`);
    await expect(p2.getByText("This page could not be found")).toBeVisible();
    await p2.goto("/invoices");
    await expect(p2.getByText("Private Customer")).toHaveCount(0);
    await other.close();
  });

  test("editor, list and detail fit the viewport", async ({ page }) => {
    await register(page);
    await addCustomer(page, "A Customer With A Rather Long Name Pty Limited");
    await page.goto("/invoices/new");
    await expectNoSidewaysScroll(page, "editor step 1");
    await page.getByLabel("Customer", { exact: true }).selectOption({ index: 1 });
    await next(page).click();
    await page.getByLabel(/Description \(line 1\)/).fill("A very long line description that should wrap rather than push the page wider than the screen ".repeat(2));
    await page.getByLabel("Unit price").fill("12345678.90");
    await expectNoSidewaysScroll(page, "editor step 2");
    await next(page).click();
    await expectNoSidewaysScroll(page, "editor step 3");
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page).toHaveURL(/\/invoices\/[0-9a-f-]{36}/);
    await expectNoSidewaysScroll(page, "draft detail");
    await page.goto("/invoices");
    await expectNoSidewaysScroll(page, "list");
  });
});
