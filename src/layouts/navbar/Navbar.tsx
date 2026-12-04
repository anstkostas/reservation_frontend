import { Link, NavLink, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "@/features/auth/useAuth";
import { Button } from "@/components/ui/button";
import { UtensilsCrossed } from "lucide-react";
import { toast } from "sonner";
import NavbarSheet from "./components/NavbarSheet";
import NavbarDropdownMenu from "./components/NavbarDropdownMenu";
import LanguageToggle from "./components/LanguageToggle";
import { useTranslation } from "react-i18next";
import { isApiError, resolveErrorMessage } from "@/lib/apiError";

/**
 * Global navigation bar.
 *
 * Logic:
 * - Shows a "Log in" button when the user is not authenticated (hidden on the login page to avoid redundancy).
 * - Shows a `NavbarDropdownMenu` when the user is logged in, with role-aware navigation links.
 * - Handles logout via `logoutAsync`; surfaces errors as a toast if the request fails.
 */
export default function Navbar() {
  const { currentUser, logoutAsync, isLoggingOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const isLoginPage = location.pathname === "/login";

  const handleLogout = async () => {
    try {
      await logoutAsync();
      navigate("/");
    } catch (err) {
      // apiFetch rejects with a normalized ApiError (a plain object, not an Error instance); anything
      // else falls back to the localized message.
      toast.error((isApiError(err) && resolveErrorMessage(t, err)) || t("navLogoutError"));
    }
  };

  return (
    <nav className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-backdrop-filter:bg-background/60">
      {/* Equal 1fr side columns keep the middle link centered on the screen, whatever the side groups' widths.
          Below md the middle link is display:none (not a grid item), so two columns are enough. */}
      <div className="container grid h-16 mx-auto items-center grid-cols-[1fr_auto] md:grid-cols-[1fr_auto_1fr] px-4">
        <div className="flex items-center gap-2">
          <NavbarSheet />
          <Link
            to="/"
            className="flex items-center gap-2 font-bold text-xl tracking-tight hover:opacity-80 transition-opacity"
          >
            <span className="hidden md:block">
              <img src="/vite.svg" alt={t("navLogoAlt")} className="h-6 w-6 inline mr-2" />
            </span>
          </Link>
        </div>

        <div className="hidden md:flex items-center gap-6 text-sm font-medium text-muted-foreground">
          {/* NavLink is active on /restaurants and /restaurants/:id (no `end`), matching Flutter. */}
          <NavLink
            to="/restaurants"
            className={({ isActive }) =>
              `flex items-center gap-2 hover:text-primary transition-colors ${isActive ? "text-primary" : ""}`
            }
          >
            <UtensilsCrossed className="h-4 w-4" />
            {t("navRestaurants")}
          </NavLink>
        </div>

        <div className="flex items-center justify-self-end gap-2 md:gap-4">
          <LanguageToggle />
          {currentUser ? (
            <NavbarDropdownMenu
              currentUser={currentUser}
              handleLogout={handleLogout}
              isLoggingOut={isLoggingOut}
            />
          ) : (
            !isLoginPage && (
              <Button asChild>
                <Link to="/login">{t("navLogIn")}</Link>
              </Button>
            )
          )}
        </div>
      </div>
    </nav>
  );
}
