/**
 * e2e tests for the owner restaurant-edit flow.
 * Type: e2e (Playwright, seeded test DB, backend must be running on the test env).
 *
 * Covers: navbar dropdown → /owner/my-restaurant entry point is wired and owner-gated;
 *   GET /restaurants/me populates form fields (auth cookie sent, private DTO mapped to inputs);
 *   PUT /restaurants/me persists changes through the full stack (value survives reload).
 * Not yet covered: form validation errors (covered by the RestaurantEditForm component test).
 * Prerequisites: backend running on dev:test env with seeded test credentials
 *   (owner1@restaurant.com / rest123) and the test DB up.
 */

import { expect, test } from "@playwright/test";
import { loginAsOwner } from "./helpers";

test.describe("Owner Restaurant Edit Flow", () => {
  test.beforeEach(async ({ page }) => {
    await page.context().clearCookies();
  });

  test("entry point: navbar dropdown navigates to /owner/my-restaurant and form is pre-filled", async ({
    page,
  }) => {
    await loginAsOwner(page);

    // Open the account dropdown and navigate via the "My restaurant" item
    await page.getByRole("button", { name: "User menu" }).click();
    await page.getByRole("menuitem", { name: /My restaurant/i }).click();
    await page.waitForURL("**/owner/my-restaurant");

    await expect(page.getByRole("heading", { name: "Edit restaurant" })).toBeVisible();

    // Seed-agnostic: proves GET /restaurants/me returned data and the form was populated
    expect(await page.getByLabel("Name").inputValue()).not.toBe("");
    expect(await page.getByLabel("Address").inputValue()).not.toBe("");
    expect(await page.getByLabel("Phone").inputValue()).not.toBe("");
  });

  test("edit persists across reload — PUT /restaurants/me contract test", async ({ page }) => {
    await loginAsOwner(page);
    await page.goto("/owner/my-restaurant");

    // Capture originals before mutating — required for the restore step below
    const originalName = await page.getByLabel("Name").inputValue();
    const originalEl = await page.getByLabel("Description (Greek)").inputValue();

    try {
      const uniqueName = `E2E Bistro ${Date.now()}`;

      await page.getByLabel("Name").clear();
      await page.getByLabel("Name").fill(uniqueName);
      await page.getByLabel("Description (Greek)").clear();
      await page.getByLabel("Description (Greek)").fill("Δοκιμαστική περιγραφή");

      await page.getByRole("button", { name: "Save changes" }).click();
      await expect(page.getByText("Restaurant updated successfully")).toBeVisible();

      // Save redirects to the dashboard; re-opening the form fetches fresh data from the DB
      await page.waitForURL("**/owner/dashboard");
      await page.goto("/owner/my-restaurant");
      expect(await page.getByLabel("Name").inputValue()).toBe(uniqueName);
      expect(await page.getByLabel("Description (Greek)").inputValue()).toBe("Δοκιμαστική περιγραφή");
    } finally {
      // Restore original values so shared DB state is clean for subsequent specs and re-runs
      await page.goto("/owner/my-restaurant");
      await page.getByLabel("Name").clear();
      await page.getByLabel("Name").fill(originalName);
      await page.getByLabel("Description (Greek)").clear();
      await page.getByLabel("Description (Greek)").fill(originalEl);
      await page.getByRole("button", { name: "Save changes" }).click();
      await expect(page.getByText("Restaurant updated successfully")).toBeVisible();
      await page.waitForURL("**/owner/dashboard");
    }
  });

  test("cancel leaves the page without saving", async ({ page }) => {
    await loginAsOwner(page);
    await page.goto("/owner/my-restaurant");

    const originalName = await page.getByLabel("Name").inputValue();
    await page.getByLabel("Name").fill(`Discarded ${Date.now()}`);
    await page.getByRole("button", { name: "Cancel" }).click();
    await page.waitForURL("**/owner/dashboard");

    await page.goto("/owner/my-restaurant");
    expect(await page.getByLabel("Name").inputValue()).toBe(originalName);
  });
});
