import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { onSessionExpired } from "@/lib/authEvents";
import { AuthContext } from "./AuthContext";
import type { AuthContextValue } from "./AuthContext";
import {
  useCurrentUserQuery,
  useLoginMutation,
  useLogoutMutation,
  useSignupMutation,
} from "./queries";

/**
 * Global Authentication Provider.
 *
 * Purpose:
 * - Orchestrates the entire auth lifecycle (check session, login, signup, logout).
 * - Connects React Query mutations with the global QueryClient to manage cache invalidation.
 *
 * State Logic:
 * - `currentUser`: Derived from `useCurrentUserQuery` (`['me']` key), masked to `undefined` once the session expires.
 * - Session expiry: `apiFetch` raises `onSessionExpired` when a token refresh fails; the `isSessionExpired` flag hides the stale cached user so `ProtectedRoute` redirects to login.
 * - `login/signup`: On success, removes all non-`['me']` queries (an expired session may have left another user's data cached), re-fetches `['me']`, and only then clears `isSessionExpired`, ensuring the UI reflects the authenticated state.
 * - `logout`: On success, resets `['me']` (its refetch fails without a session, so `currentUser` becomes undefined) and removes ALL other queries so sensitive data (e.g., the user's reservations) is cleared from the cache.
 *
 * @param {ReactNode} props.children - Child components to wrap.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();

  const [isSessionExpired, setIsSessionExpired] = useState(false);

  // A local flag rather than a cache call: setQueryData(['me'], undefined) is a no-op in TanStack v5,
  // and resetting/removing ['me'] refetches it, which 401s again and loops (see lib/fetch.ts).
  useEffect(() => onSessionExpired(() => setIsSessionExpired(true)), []);

  const { data: cachedUser, isLoading: isLoadingUser } = useCurrentUserQuery();
  const currentUser = isSessionExpired ? undefined : cachedUser;

  // Await the ['me'] refetch BEFORE clearing the flag — clearing first would briefly expose the
  // previous session's cached user (LoginPage would redirect using the wrong role).
  const refreshUserAfterAuth = async (): Promise<void> => {
    // Query keys are not user-scoped (e.g. ['my-reservations']), so data cached by an expired session
    // would flash for the next user. Safe to remove here: protected pages are unmounted on /login.
    queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== "me" });
    await queryClient.invalidateQueries({ queryKey: ["me"] });
    setIsSessionExpired(false);
  };

  const loginMutation = useLoginMutation({ onSuccess: refreshUserAfterAuth });

  const signupMutation = useSignupMutation({ onSuccess: refreshUserAfterAuth });

  const logoutMutation = useLogoutMutation({
    onSuccess: () => {
      queryClient.resetQueries({ queryKey: ["me"] });
      // Remove (not just invalidate) every other query: invalidation keeps the previous user's data
      // cached, so the next user to log in on this tab could briefly see it. ['me'] is excluded because
      // its active observer is already handled by the reset above.
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== "me" });
    },
  });

  const value: AuthContextValue = {
    currentUser,
    isLoadingUser,

    loginAsync: loginMutation.mutateAsync,
    isLoggingIn: loginMutation.isPending,

    signupAsync: signupMutation.mutateAsync,

    logoutAsync: logoutMutation.mutateAsync,
    isLoggingOut: logoutMutation.isPending,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
