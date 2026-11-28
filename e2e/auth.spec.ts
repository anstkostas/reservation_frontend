/**
 * e2e tests for the authentication flow.
 * Type: e2e (Playwright, seeded test DB, backend must be running on the test env).
 *
 * Covers: customer login redirects to /my-reservations; owner login redirects to /owner/dashboard;
 *   logout clears session and redirects to home, then blocks access to protected routes;
 *   unauthenticated direct navigation to /my-reservations redirects to /login;
 *   failed login (wrong password) keeps user on /login;
 *   mid-session expiry (cookies cleared, client-side navigation) redirects to /login on the next request.
 * Not yet covered: signup flow; token refresh behaviour across tabs; session persistence
 *   across page reload; signup as owner with restaurant selection.
 * Prerequisites: backend running on dev:test env with seeded test credentials
 *   (customer1@test.com / cust123, owner1@restaurant.com / rest123).
 */

import { expect, test } from "@playwright/test";
import {
  CUSTOMER_EMAIL,
  CUSTOMER_PASSWORD,
  loginAsCustomer,
  loginAsOwner,
} from "./helpers";

test.describe("Auth Flow", () => {
  test.beforeEach(async ({ page }) => {
    await page.context().clearCookies();
  });

  test("successful login redirects customer to /my-reservations", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(CUSTOMER_EMAIL);
    await page.getByLabel("Password").fill(CUSTOMER_PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page).toHaveURL(/\/my-reservations$/);
  });

  test("logout redirects away from protected pages", async ({ page }) => {
    await loginAsCustomer(page);

    await page.getByRole("button", { name: "User menu" }).click();
    await page.getByRole("menuitem", { name: "Logout" }).click();

    await expect(page).toHaveURL(/\/$/);
    await page.goto("/my-reservations");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("unauthenticated user is redirected from /my-reservations to /login", async ({ page }) => {
    await page.goto("/my-reservations");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("failed login keeps user on /login", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(CUSTOMER_EMAIL);
    await page.getByLabel("Password").fill("wrongpassword");
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page).toHaveURL(/\/login$/);
  });

  test("successful owner login redirects to /owner/dashboard", async ({ page }) => {
    await loginAsOwner(page);

    await expect(page).toHaveURL(/\/owner\/dashboard$/);
  });

  test("mid-session expiry redirects to /login on the next request", async ({ page }) => {
    // Registered before login so a fast response is not missed. Clearing cookies while the dashboard's
    // own request is still in flight would trigger the redirect early and race the menu click below.
    const dashboardLoaded = page.waitForResponse(
      (res) => res.url().includes("/reservations/owner-reservations") && res.ok()
    );
    await loginAsOwner(page);
    await dashboardLoaded;

    // Kill the session without reloading — clearing both auth cookies means the next request 401s
    // and the silent refresh fails too
    await page.context().clearCookies();

    // Client-side navigation (no reload — a reload is a cold start, which redirected even before the
    // fix) to a page whose data is not cached yet, so it must send a request
    await page.getByRole("button", { name: "User menu" }).click();
    await page.getByRole("menuitem", { name: /My restaurant/i }).click();

    // DATA_FLOW.md refresh-failure row: currentUser masked → ProtectedRoute redirects to /login
    await expect(page).toHaveURL(/\/login$/);
  });
});
