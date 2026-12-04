/**
 * Component tests for layouts/navbar/Navbar.tsx — the logout failure toast.
 * Type: component (RTL render + userEvent; useAuth and sonner's toast mocked; MemoryRouter for Links).
 * Oracle: TODO.md issue "logout failure toast has a bare English fallback" — apiFetch rejects with a
 *   normalized ApiError, whose message is shown; the localized `navLogoutError` (src/locales/en.json) is
 *   the fallback when it carries none.
 * Covers: a rejected logout toasts the ApiError's message; an ApiError without a message toasts the
 *   localized fallback.
 * Not yet covered: successful logout navigates to "/", Log in button visibility on /login, centering
 *   (visual — manual check).
 */
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { toast } from "sonner";
import { vi } from "vitest";
import { Role } from "@/constants";
import { useAuth } from "@/features/auth/useAuth";
import i18n from "@/lib/i18n";
import Navbar from "@/layouts/navbar/Navbar";
import { createTestUser } from "@/tests/fixtures/builders";
import type { ApiError } from "@/types/api";

vi.mock("@/features/auth/useAuth", () => ({
  useAuth: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn() },
}));

const mockUseAuth = vi.mocked(useAuth);

function mockLogoutRejection(error: ApiError): void {
  mockUseAuth.mockReturnValue({
    currentUser: createTestUser({ role: Role.CUSTOMER }),
    isLoadingUser: false,
    loginAsync: vi.fn(),
    isLoggingIn: false,
    signupAsync: vi.fn(),
    logoutAsync: vi.fn().mockRejectedValue(error),
    isLoggingOut: false,
  });
}

async function clickLogout(): Promise<void> {
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <Navbar />
    </MemoryRouter>
  );
  await user.click(screen.getByRole("button", { name: i18n.t("navUserMenu") }));
  await user.click(await screen.findByRole("menuitem", { name: i18n.t("navLogout") }));
}

describe("Navbar logout failure", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("toasts the ApiError's message", async () => {
    mockLogoutRejection({ message: "Server is down" });

    await clickLogout();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Server is down"));
  });

  it("toasts the localized fallback when the ApiError has no message", async () => {
    mockLogoutRejection({ message: "" });

    await clickLogout();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(i18n.t("navLogoutError")));
  });
});
