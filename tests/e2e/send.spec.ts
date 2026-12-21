import { expect, test, type Page } from "@playwright/test";
import { expectNoSidewaysScroll, register } from "./helpers";

/** Registers, adds a customer with an email, and issues a $115.00 invoice. Returns the invoice id. */
async function issuedInvoice(page: Page, customerEmail = "tane@customer.example") {
  await register(page);
  await page.goto("/customers/new");
  await page.getByLabel("Customer name").fill("Tāne Customer");
  if (customerEmail) await page.getByLabel("Email").fill(customerEmail);
  await page.getByRole("button", { name: "Add customer" }).click();
  await expect(page).toHaveURL(/\/customers\/[0-9a-f-]{36}/);

  await page.goto("/invoices/new");
  await page.getByLabel("Customer", { exact: true }).selectOption({ label: "Tāne Customer" });
  await page.getByRole("button", { name: /^Next/ }).click();
  await page.getByLabel(/Description \(line 1\)/).fill("Māori carving");
  await page.getByLabel("Quantity").fill("1");
  await page.getByLabel("Unit price").fill("115");
  await page.getByRole("button", { name: /^Next/ }).click();
  await page.getByRole("button", { name: "Issue invoice" }).click();
  await expect(page).toHaveURL(/\/invoices\/[0-9a-f-]{36}\?issued=1$/);
  return page.url().match(/invoices\/([0-9a-f-]{36})/)![1];
}

const history = (page: Page) => page.getByLabel("Email history").locator("li");

test.describe("PDF and email", () => {
  test("PDF is served, and an email is sent once even on a double-click", async ({ page }) => {
    const id = await issuedInvoice(page);

    // PDF: inline + download links exist and the server returns a real PDF to the signed-in user.
    await expect(page.getByRole("link", { name: "View PDF" })).toHaveAttribute("href", `/api/v1/invoices/${id}/pdf`);
    await expect(page.getByRole("link", { name: "Download PDF" })).toHaveAttribute("href", `/api/v1/invoices/${id}/pdf?download=1`);
    const pdf = await page.request.get(`/api/v1/invoices/${id}/pdf`);
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()["content-type"]).toBe("application/pdf");
    expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");

    await expect(page.getByLabel("Email history")).toContainText("Not emailed yet.");

    await page.getByRole("button", { name: "Send by email" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel("Send to")).toHaveValue("tane@customer.example");
    await expectNoSidewaysScroll(page, "send dialog");
    await dialog.getByLabel("Message (optional)").fill("Thanks for your business");
    await dialog.getByRole("button", { name: "Review" }).click();
    await expect(dialog).toContainText("tane@customer.example");
    await expect(dialog).toContainText("$115.00");
    await expectNoSidewaysScroll(page, "send confirm");

    // Confirmation step: sending only happens on the explicit button, and a double-click sends once.
    await expect(history(page)).toHaveCount(0);
    await dialog.getByRole("button", { name: "Send invoice" }).dblclick();
    await expect(dialog.getByRole("status")).toContainText("accepted for sending");
    await dialog.getByRole("button", { name: "Done" }).click();

    await expect(history(page)).toHaveCount(1);
    await expect(history(page).first()).toContainText("tane@customer.example");
    await expect(history(page).first()).toContainText("Accepted by email service");
    await page.reload();
    await expect(history(page)).toHaveCount(1);
  });

  test("a failed send is shown honestly and can be retried with another address", async ({ page }) => {
    await issuedInvoice(page);
    await page.getByRole("button", { name: "Send by email" }).click();
    const dialog = page.getByRole("dialog");

    // Bad address is caught before anything is sent.
    await dialog.getByLabel("Send to").fill("not-an-email");
    await dialog.getByRole("button", { name: "Review" }).click();
    await expect(dialog.getByRole("alert")).toHaveText("Enter a valid email address.");

    await dialog.getByLabel("Send to").fill("fail@example.test"); // the mock provider refuses fail* addresses
    await dialog.getByRole("button", { name: "Review" }).click();
    await dialog.getByRole("button", { name: "Send invoice" }).click();
    await expect(dialog.getByRole("alert")).toContainText("Nothing was sent");
    await dialog.getByRole("button", { name: "Back" }).click();

    await dialog.getByLabel("Send to").fill("ok@example.test");
    await dialog.getByRole("button", { name: "Review" }).click();
    await dialog.getByRole("button", { name: "Send invoice" }).click();
    await expect(dialog.getByRole("status")).toContainText("accepted for sending");
    await dialog.getByRole("button", { name: "Done" }).click();

    await expect(history(page)).toHaveCount(2);
    await expect(history(page).filter({ hasText: "fail@example.test" })).toContainText("Not sent");
    await expect(history(page).filter({ hasText: "ok@example.test" })).toContainText("Accepted by email service");
    await expectNoSidewaysScroll(page, "invoice detail with history");
  });

  test("another signed-in user cannot fetch the PDF", async ({ page, browser }) => {
    const id = await issuedInvoice(page);
    const other = await browser.newContext({ baseURL: test.info().project.use.baseURL });
    const otherPage = await other.newPage();
    await register(otherPage);
    expect((await otherPage.request.get(`/api/v1/invoices/${id}/pdf`)).status()).toBe(404);
    await otherPage.goto(`/invoices/${id}`);
    await expect(otherPage.getByText(/not found|404/i).first()).toBeVisible();
    await other.close();
  });
});
