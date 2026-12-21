import { expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

export const PASSWORD = "correct-horse-battery";
export const newEmail = () => `e2e_${randomUUID().slice(0, 8)}@test.invoiceflow.local`;

export async function register(page: Page, email = newEmail(), business = "Playwright Plumbing") {
  await page.goto("/register");
  await page.getByLabel("Your name").fill("Pat Tester");
  await page.getByLabel("Business name").fill(business);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  return email;
}

/** Fails if the page scrolls sideways OR any visible element pokes out past the right edge. */
export async function expectNoSidewaysScroll(page: Page, label: string) {
  // Use the configured viewport, not window.innerWidth: emulated phones widen the layout
  // viewport to fit overflowing content, which would hide exactly the bug we look for.
  const vw = page.viewportSize()!.width;
  const { overflow, offenders } = await page.evaluate((vw) => {
    const offenders: string[] = [];
    for (const el of Array.from(document.body.querySelectorAll("*"))) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.right > vw + 1) offenders.push(`${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}.${String(el.className).slice(0, 40)}`);
    }
    return { overflow: document.documentElement.scrollWidth - vw, offenders: offenders.slice(0, 5) };
  }, vw);
  expect(overflow, `${label} scrolls sideways`).toBeLessThanOrEqual(0);
  expect(offenders, `${label} has elements past the right edge`).toEqual([]);
}

/** 1x1 transparent PNG. */
export const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);
