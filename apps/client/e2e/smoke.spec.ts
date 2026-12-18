import { expect, test } from "@playwright/test";

test("boots into the world without errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });

  await page.goto("/");
  await expect(page).toHaveTitle("Shayville");
  await expect(page.locator("#app canvas")).toBeVisible();
  expect(errors).toEqual([]);
});
