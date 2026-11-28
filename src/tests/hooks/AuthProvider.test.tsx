/**
 * Unit tests for AuthProvider (features/auth/AuthProvider.tsx), exercised through useAuth().
 * Type: unit (hook) — auth api.ts mocked; the real queries.ts hooks run against a real QueryClient so
 * the provider's cache wiring is observable.
 * Covers: cold start (isLoadingUser while ['me'] is pending, then currentUser); logged-out start (me
 * rejects → currentUser undefined); login success refetches ['me'] → currentUser updates; login failure
 * rejects without refetching ['me']; isLoggingIn while pending (regression-guard); signup success
 * refetches ['me'] → currentUser updates; logout success resets ['me'] → currentUser undefined; logout
 * wipes the previous user's other cached data; logout failure rejects and keeps the user signed in;
 * isLoggingOut while pending (regression-guard); session expiry (notifySessionExpired) clears
 * currentUser without refetching ['me']; re-login after expiry never exposes the expired user while
 * ['me'] refetches; re-login after expiry wipes the expired session's other cached data.
 * Not yet covered: signup failure (same "no refetch on error" wiring as login).
 * Possible expansions: AuthContext value exposes exactly the 7 documented fields.
 */
import type { ReactElement, ReactNode } from "react";
import { act, renderHook, waitFor, type RenderHookResult } from "@testing-library/react";
import { vi } from "vitest";
import type { QueryClient } from "@tanstack/react-query";
import { login, logout, me, signup, type SignupApiPayload } from "@/features/auth/api";
import type { AuthContextValue } from "@/features/auth/AuthContext";
import { AuthProvider } from "@/features/auth/AuthProvider";
import { useAuth } from "@/features/auth/useAuth";
import { notifySessionExpired } from "@/lib/authEvents";
import type { LoginFormValues } from "@/features/auth/schemas";
import { Role } from "@/constants";
import type { ApiError, ApiResponse, Reservation, User } from "@/types/api";
import { createSuccessResponse, createTestReservation, createTestUser } from "@/tests/fixtures/builders";
import { createQueryWrapper, createTestQueryClient } from "@/tests/fixtures/queryWrapper";

vi.mock("@/features/auth/api", () => ({
  login: vi.fn(),
  me: vi.fn(),
  logout: vi.fn(),
  signup: vi.fn(),
}));

const mockLogin = vi.mocked(login);
const mockMe = vi.mocked(me);
const mockLogout = vi.mocked(logout);
const mockSignup = vi.mocked(signup);

const unauthenticated: ApiError = { message: "Unauthorized" };
const credentials: LoginFormValues = { email: "test@example.com", password: "Secret123!" };
const signupPayload: SignupApiPayload = {
  firstname: "New",
  lastname: "Customer",
  email: "new@example.com",
  password: "Secret123!",
  role: Role.CUSTOMER,
};

let queryClient: QueryClient;

/** A promise the test resolves by hand — used to observe pending flags mid-request. */
function createDeferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

/** Renders useAuth() inside QueryClientProvider + AuthProvider, bound to this test's client. */
function renderUseAuth(): RenderHookResult<AuthContextValue, unknown> {
  const QueryWrapper = createQueryWrapper(queryClient);
  function Wrapper({ children }: { children: ReactNode }): ReactElement {
    return (
      <QueryWrapper>
        <AuthProvider>{children}</AuthProvider>
      </QueryWrapper>
    );
  }
  return renderHook(() => useAuth(), { wrapper: Wrapper });
}

/** Renders the provider with a signed-in user and waits until currentUser is populated. */
async function renderSignedIn(user: User): Promise<RenderHookResult<AuthContextValue, unknown>> {
  mockMe.mockResolvedValueOnce(createSuccessResponse(user));
  const rendered = renderUseAuth();
  await waitFor(() => expect(rendered.result.current.currentUser).toEqual(user));
  return rendered;
}

/** Renders the provider for a visitor with no session and waits for the auth check to settle. */
async function renderSignedOut(): Promise<RenderHookResult<AuthContextValue, unknown>> {
  mockMe.mockRejectedValueOnce(unauthenticated);
  const rendered = renderUseAuth();
  await waitFor(() => expect(rendered.result.current.isLoadingUser).toBe(false));
  return rendered;
}

beforeEach(() => {
  vi.clearAllMocks();
  queryClient = createTestQueryClient();
});

afterEach(() => {
  queryClient.clear();
});

describe("AuthProvider — session check", () => {
  it("reports isLoadingUser while the auth check is pending, then exposes the current user", async () => {
    const user = createTestUser();
    const pendingMe = createDeferred<ApiResponse<User>>();
    mockMe.mockReturnValueOnce(pendingMe.promise);

    const { result } = renderUseAuth();

    // DATA_FLOW.md §Initial load: cold cache → isLoading true, data undefined
    expect(result.current.isLoadingUser).toBe(true);
    expect(result.current.currentUser).toBeUndefined();

    await act(async () => pendingMe.resolve(createSuccessResponse(user)));

    await waitFor(() => expect(result.current.isLoadingUser).toBe(false));
    expect(result.current.currentUser).toEqual(user);
  });

  it("leaves currentUser undefined when there is no session", async () => {
    const { result } = await renderSignedOut();

    // DATA_FLOW.md §Request lifecycle: a 401 on ['me'] signals unauthenticated immediately
    expect(result.current.currentUser).toBeUndefined();
    expect(mockMe).toHaveBeenCalledTimes(1);
  });
});

describe("AuthProvider — login", () => {
  it("refetches the current user after a successful login", async () => {
    const user = createTestUser();
    const { result } = await renderSignedOut();
    mockLogin.mockResolvedValue(createSuccessResponse(user));
    mockMe.mockResolvedValue(createSuccessResponse(user));

    await act(() => result.current.loginAsync(credentials));

    // DATA_FLOW.md §Cache invalidation map: useLoginMutation → ['me'] refetches current user
    await waitFor(() => expect(result.current.currentUser).toEqual(user));
    expect(mockMe).toHaveBeenCalledTimes(2);
    expect(mockLogin.mock.calls[0]?.[0]).toEqual(credentials);
  });

  it("rejects and does not refetch the current user when login fails", async () => {
    const loginError: ApiError = { message: "Invalid credentials" };
    const { result } = await renderSignedOut();
    mockLogin.mockRejectedValue(loginError);

    await expect(act(() => result.current.loginAsync(credentials))).rejects.toEqual(loginError);

    expect(mockMe).toHaveBeenCalledTimes(1);
    expect(result.current.currentUser).toBeUndefined();
  });

  it("reports isLoggingIn while the login request is in flight", async () => {
    const { result } = await renderSignedOut();
    const pendingLogin = createDeferred<ApiResponse<User>>();
    mockLogin.mockReturnValue(pendingLogin.promise);
    mockMe.mockResolvedValue(createSuccessResponse(createTestUser()));

    let loginPromise: Promise<ApiResponse<User>> = Promise.resolve(createSuccessResponse(createTestUser()));
    act(() => {
      loginPromise = result.current.loginAsync(credentials);
    });

    // regression-guard: not in spec — isLoggingIn mirrors the login mutation's pending state
    await waitFor(() => expect(result.current.isLoggingIn).toBe(true));
    await act(async () => {
      pendingLogin.resolve(createSuccessResponse(createTestUser()));
      await loginPromise;
    });
    // The pending → idle notification is batched by TanStack's notifyManager, so wait for it
    await waitFor(() => expect(result.current.isLoggingIn).toBe(false));
  });
});

describe("AuthProvider — signup", () => {
  it("refetches the current user after a successful signup", async () => {
    const newUser = createTestUser({ id: "user-new", email: signupPayload.email });
    const { result } = await renderSignedOut();
    mockSignup.mockResolvedValue(createSuccessResponse(newUser));
    mockMe.mockResolvedValue(createSuccessResponse(newUser));

    await act(() => result.current.signupAsync(signupPayload));

    // DATA_FLOW.md §Cache invalidation map: useSignupMutation → ['me'] refetches current user
    await waitFor(() => expect(result.current.currentUser).toEqual(newUser));
    expect(mockMe).toHaveBeenCalledTimes(2);
    expect(mockSignup.mock.calls[0]?.[0]).toEqual(signupPayload);
  });
});

describe("AuthProvider — logout", () => {
  /** Seeds a user-specific dataset that logout must not leave behind for the next session. */
  function seedUserReservations(): void {
    queryClient.setQueryData<ApiResponse<Reservation[]>>(
      ["my-reservations"],
      createSuccessResponse([createTestReservation()])
    );
  }

  it("clears the current user after a successful logout", async () => {
    const { result } = await renderSignedIn(createTestUser());
    mockLogout.mockResolvedValue(createSuccessResponse(null));
    // After logout the session cookie is gone, so the auth check that follows the reset fails
    mockMe.mockRejectedValue(unauthenticated);

    await act(() => result.current.logoutAsync());

    // DATA_FLOW.md §Initial load: logout → resetQueries(['me']) — the user must not survive logout
    await waitFor(() => expect(result.current.currentUser).toBeUndefined());
  });

  it("wipes the previous user's cached data on logout", async () => {
    const { result } = await renderSignedIn(createTestUser());
    seedUserReservations();
    mockLogout.mockResolvedValue(createSuccessResponse(null));
    mockMe.mockRejectedValue(unauthenticated);

    await act(() => result.current.logoutAsync());

    // DATA_FLOW.md §Cache invalidation map: logout wipes every cached dataset (sensitive data must not
    // survive for the next user on this tab)
    expect(queryClient.getQueryData(["my-reservations"])).toBeUndefined();
  });

  it("rejects and keeps the user signed in when logout fails", async () => {
    const user = createTestUser();
    const logoutError: ApiError = { message: "Server error" };
    const { result } = await renderSignedIn(user);
    seedUserReservations();
    mockLogout.mockRejectedValue(logoutError);

    await expect(act(() => result.current.logoutAsync())).rejects.toEqual(logoutError);

    expect(result.current.currentUser).toEqual(user);
    expect(queryClient.getQueryState(["me"])?.isInvalidated).toBe(false);
    expect(queryClient.getQueryState(["my-reservations"])?.isInvalidated).toBe(false);
  });

  it("reports isLoggingOut while the logout request is in flight", async () => {
    const { result } = await renderSignedIn(createTestUser());
    const pendingLogout = createDeferred<ApiResponse<null>>();
    mockLogout.mockReturnValue(pendingLogout.promise);
    mockMe.mockRejectedValue(unauthenticated);

    let logoutPromise: Promise<ApiResponse<null>> = Promise.resolve(createSuccessResponse(null));
    act(() => {
      logoutPromise = result.current.logoutAsync();
    });

    // regression-guard: not in spec — isLoggingOut mirrors the logout mutation's pending state
    await waitFor(() => expect(result.current.isLoggingOut).toBe(true));
    await act(async () => {
      pendingLogout.resolve(createSuccessResponse(null));
      await logoutPromise;
    });
    await waitFor(() => expect(result.current.isLoggingOut).toBe(false));
  });
});

describe("AuthProvider — session expiry", () => {
  it("clears currentUser when the session expires, without refetching ['me']", async () => {
    const { result } = await renderSignedIn(createTestUser());

    // lib/fetch.ts refresh-failure path: "Announce it; AuthProvider clears currentUser"
    act(() => notifySessionExpired());

    expect(result.current.currentUser).toBeUndefined();
    // lib/fetch.ts: a ['me'] refetch here 401s again and restarts the cycle — must not happen
    expect(mockMe).toHaveBeenCalledTimes(1);
  });

  it("never exposes the expired session's user while logging in again", async () => {
    const expiredUser = createTestUser({ id: "user-expired", email: "old@example.com" });
    const newUser = createTestUser({ id: "user-new", email: "new@example.com" });
    const { result } = await renderSignedIn(expiredUser);
    act(() => notifySessionExpired());

    const pendingMe = createDeferred<ApiResponse<User>>();
    mockLogin.mockResolvedValue(createSuccessResponse(newUser));
    mockMe.mockReturnValue(pendingMe.promise);

    let loginPromise: Promise<ApiResponse<User>> = Promise.resolve(createSuccessResponse(newUser));
    act(() => {
      loginPromise = result.current.loginAsync(credentials);
    });

    // AuthProvider JSDoc: re-fetches ['me'] and only then clears isSessionExpired — while the
    // refetch is in flight the old cached user must stay hidden
    await waitFor(() => expect(mockMe).toHaveBeenCalledTimes(2));
    expect(result.current.currentUser).toBeUndefined();

    await act(async () => {
      pendingMe.resolve(createSuccessResponse(newUser));
      await loginPromise;
    });
    expect(result.current.currentUser).toEqual(newUser);
  });

  it("wipes data cached by the expired session when the next user logs in", async () => {
    const newUser = createTestUser({ id: "user-new", email: "new@example.com" });
    const { result } = await renderSignedIn(createTestUser({ id: "user-expired" }));
    queryClient.setQueryData<ApiResponse<Reservation[]>>(
      ["my-reservations"],
      createSuccessResponse([createTestReservation()])
    );
    act(() => notifySessionExpired());
    mockLogin.mockResolvedValue(createSuccessResponse(newUser));
    mockMe.mockResolvedValue(createSuccessResponse(newUser));

    await act(() => result.current.loginAsync(credentials));

    // DATA_FLOW.md §Initial load (Login / signup row): non-['me'] queries are removed — keys are not
    // user-scoped, so the expired session's reservations must not reach the next user
    expect(queryClient.getQueryData(["my-reservations"])).toBeUndefined();
    expect(result.current.currentUser).toEqual(newUser);
  });
});
