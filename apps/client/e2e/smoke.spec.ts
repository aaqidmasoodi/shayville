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

test("walks and switches to night without errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });

  await page.goto("/");
  await page.keyboard.press("KeyP");
  // Stats only fill in once frames are being drawn.
  await expect(page.locator("#stats")).toContainText("draws", { timeout: 20_000 });
  await page.keyboard.down("KeyW");
  // Moving captures the mouse, so looking around never needs a click.
  await page.waitForFunction(() => document.pointerLockElement?.tagName === "CANVAS");
  await page.keyboard.press("KeyN");
  await expect(page.getByRole("button", { name: "Day" })).toBeVisible();
  await page.keyboard.up("KeyW");
  expect(errors).toEqual([]);
});

test("flies over a generated world and lands again", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 640, height: 360 });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });

  await page.goto("/world.html?world=Baghdad");
  await page.waitForSelector("html[data-ready]", { timeout: 60_000 });
  await expect(page.locator("#where")).toContainText("camp");
  // F rather than two quick taps of Space: CI draws in software, too slowly for "quick".
  await page.keyboard.press("KeyF");
  await expect(page.locator("html")).toHaveAttribute("data-flying", "true", { timeout: 20_000 });
  await page.keyboard.press("KeyF");
  await expect(page.locator("html")).toHaveAttribute("data-flying", "false", { timeout: 20_000 });
  expect(errors).toEqual([]);
});

test("draws the map of a generated world", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/map.html?world=Baghdad");
  await expect(page.locator("#seals li")).toHaveCount(7);
  await expect(page.locator("#wonders li")).toHaveCount(5);
  expect(errors).toEqual([]);
});
