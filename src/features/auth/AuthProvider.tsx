import type { ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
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
 * - `currentUser`: Derived from `useCurrentUserQuery` (`['me']` key).
 * - `login/signup`: On success, invalidates `['me']` to force a re-fetch of the user, ensuring the UI reflects the authenticated state.
 * - `logout`: On success, resets `['me']` (its refetch fails without a session, so `currentUser` becomes undefined) and removes ALL other queries so sensitive data (e.g., the user's reservations) is cleared from the cache.
 *
 * @param {ReactNode} props.children - Child components to wrap.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();

  const { data: currentUser, isLoading: isLoadingUser } = useCurrentUserQuery();

  const loginMutation = useLoginMutation({
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["me"] });
    },
  });

  const signupMutation = useSignupMutation({
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["me"] });
    },
  });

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
