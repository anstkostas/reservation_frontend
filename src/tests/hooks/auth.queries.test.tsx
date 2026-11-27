/**
 * Unit tests for the auth feature query hooks (features/auth/queries.ts).
 * Type: unit (hook) — feature api.ts mocked, real QueryClient per test.
 * Covers: useCurrentUserQuery (fetch + select → User under ['me'], staleTime 5min, retry off, rejected
 * me → isError with the same ApiError); useLoginMutation, useSignupMutation, useLogoutMutation (each:
 * variables forwarded to the api function, caller onSuccess receives the response, caller onError
 * receives the ApiError, no cache side effect of its own without caller options).
 * Not yet covered: none — the ['me'] invalidation/reset on login, signup and logout is wired by
 * AuthProvider through these hooks' options, so it belongs to an AuthProvider test, not this file.
 * Possible expansions: caller-supplied options overriding mutationFn (options are spread after it).
 */
import { act, renderHook, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import type { QueryClient } from "@tanstack/react-query";
import { login, logout, me, signup, type SignupApiPayload } from "@/features/auth/api";
import {
  useCurrentUserQuery,
  useLoginMutation,
  useLogoutMutation,
  useSignupMutation,
} from "@/features/auth/queries";
import type { LoginFormValues } from "@/features/auth/schemas";
import { Role } from "@/constants";
import type { ApiError, ApiResponse, User } from "@/types/api";
import { createSuccessResponse, createTestUser } from "@/tests/fixtures/builders";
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

const FIVE_MINUTES_MS = 5 * 60 * 1000;

const credentials: LoginFormValues = { email: "test@example.com", password: "Secret123!" };

const signupPayload: SignupApiPayload = {
  firstname: "New",
  lastname: "Owner",
  email: "owner@example.com",
  password: "Secret123!",
  role: Role.OWNER,
  restaurantId: "restaurant-1",
};

const apiError: ApiError = { message: "Request failed" };

let queryClient: QueryClient;

/** Seeds ['me'] so a test can prove a mutation leaves the current-user cache untouched. */
function seedCurrentUser(user: User): void {
  queryClient.setQueryData<ApiResponse<User>>(["me"], createSuccessResponse(user));
}

/** Asserts ['me'] still holds the seeded user and was neither invalidated nor reset. */
function expectCurrentUserUntouched(user: User): void {
  const state = queryClient.getQueryState(["me"]);
  expect(state?.isInvalidated).toBe(false);
  expect(queryClient.getQueryData<ApiResponse<User>>(["me"])?.data).toEqual(user);
}

beforeEach(() => {
  vi.clearAllMocks();
  queryClient = createTestQueryClient();
});

afterEach(() => {
  queryClient.clear();
});

describe("useCurrentUserQuery", () => {
  it("fetches and returns the unwrapped user under ['me']", async () => {
    const user = createTestUser();
    mockMe.mockResolvedValue(createSuccessResponse(user));

    const { result } = renderHook(() => useCurrentUserQuery(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockMe).toHaveBeenCalledTimes(1);
    expect(result.current.data).toEqual(user);
    expect(queryClient.getQueryCache().find({ queryKey: ["me"], exact: true })).toBeDefined();
  });

  it("keeps the current user fresh for 5 minutes", async () => {
    mockMe.mockResolvedValue(createSuccessResponse(createTestUser()));

    const { result } = renderHook(() => useCurrentUserQuery(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const query = queryClient.getQueryCache().find({ queryKey: ["me"] });
    // DATA_FLOW.md §Request lifecycle: useCurrentUserQuery staleTime = 5min (observer option in v5)
    expect(query?.observers[0]?.options.staleTime).toBe(FIVE_MINUTES_MS);
  });

  it("does not retry — a failed auth check surfaces immediately as an error", async () => {
    mockMe.mockRejectedValue(apiError);

    const { result } = renderHook(() => useCurrentUserQuery(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    const query = queryClient.getQueryCache().find({ queryKey: ["me"] });
    // DATA_FLOW.md §Request lifecycle: retry: false — a 401 signals unauthenticated immediately
    expect(query?.options.retry).toBe(false);
    expect(mockMe).toHaveBeenCalledTimes(1);
    expect(result.current.error).toBe(apiError);
    expect(result.current.data).toBeUndefined();
  });
});

describe("useLoginMutation", () => {
  it("sends the credentials to the login api", async () => {
    mockLogin.mockResolvedValue(createSuccessResponse(createTestUser()));

    const { result } = renderHook(() => useLoginMutation(), {
      wrapper: createQueryWrapper(queryClient),
    });
    await act(() => result.current.mutateAsync(credentials));

    expect(mockLogin).toHaveBeenCalledTimes(1);
    // TanStack v5 passes (variables, context) to mutationFn — assert on the variables only
    expect(mockLogin.mock.calls[0]?.[0]).toEqual(credentials);
  });

  it("calls the caller's onSuccess with the login response", async () => {
    const response = createSuccessResponse(createTestUser());
    mockLogin.mockResolvedValue(response);
    const onSuccess = vi.fn();

    const { result } = renderHook(() => useLoginMutation({ onSuccess }), {
      wrapper: createQueryWrapper(queryClient),
    });
    await act(() => result.current.mutateAsync(credentials));

    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(onSuccess.mock.calls[0]?.[0]).toEqual(response);
  });

  it("calls the caller's onError with the ApiError when login fails", async () => {
    mockLogin.mockRejectedValue(apiError);
    const onError = vi.fn();

    const { result } = renderHook(() => useLoginMutation({ onError }), {
      wrapper: createQueryWrapper(queryClient),
    });

    await expect(act(() => result.current.mutateAsync(credentials))).rejects.toEqual(apiError);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0]?.[0]).toEqual(apiError);
  });

  it("leaves the ['me'] cache untouched on its own (AuthProvider wires the invalidation)", async () => {
    const user = createTestUser();
    seedCurrentUser(user);
    mockLogin.mockResolvedValue(createSuccessResponse(createTestUser({ id: "user-2" })));

    const { result } = renderHook(() => useLoginMutation(), {
      wrapper: createQueryWrapper(queryClient),
    });
    await act(() => result.current.mutateAsync(credentials));

    expectCurrentUserUntouched(user);
  });
});

describe("useSignupMutation", () => {
  it("sends the signup payload to the signup api", async () => {
    mockSignup.mockResolvedValue(createSuccessResponse(createTestUser()));

    const { result } = renderHook(() => useSignupMutation(), {
      wrapper: createQueryWrapper(queryClient),
    });
    await act(() => result.current.mutateAsync(signupPayload));

    expect(mockSignup).toHaveBeenCalledTimes(1);
    expect(mockSignup.mock.calls[0]?.[0]).toEqual(signupPayload);
  });

  it("calls the caller's onSuccess with the signup response", async () => {
    const response = createSuccessResponse(createTestUser({ role: Role.OWNER }));
    mockSignup.mockResolvedValue(response);
    const onSuccess = vi.fn();

    const { result } = renderHook(() => useSignupMutation({ onSuccess }), {
      wrapper: createQueryWrapper(queryClient),
    });
    await act(() => result.current.mutateAsync(signupPayload));

    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(onSuccess.mock.calls[0]?.[0]).toEqual(response);
  });

  it("calls the caller's onError with the ApiError when signup fails", async () => {
    mockSignup.mockRejectedValue(apiError);
    const onError = vi.fn();

    const { result } = renderHook(() => useSignupMutation({ onError }), {
      wrapper: createQueryWrapper(queryClient),
    });

    await expect(act(() => result.current.mutateAsync(signupPayload))).rejects.toEqual(apiError);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0]?.[0]).toEqual(apiError);
  });

  it("leaves the ['me'] cache untouched on its own (AuthProvider wires the invalidation)", async () => {
    const user = createTestUser();
    seedCurrentUser(user);
    mockSignup.mockResolvedValue(createSuccessResponse(createTestUser({ id: "user-2" })));

    const { result } = renderHook(() => useSignupMutation(), {
      wrapper: createQueryWrapper(queryClient),
    });
    await act(() => result.current.mutateAsync(signupPayload));

    expectCurrentUserUntouched(user);
  });
});

describe("useLogoutMutation", () => {
  it("calls the logout api once", async () => {
    mockLogout.mockResolvedValue(createSuccessResponse(null));

    const { result } = renderHook(() => useLogoutMutation(), {
      wrapper: createQueryWrapper(queryClient),
    });
    await act(() => result.current.mutateAsync());

    expect(mockLogout).toHaveBeenCalledTimes(1);
  });

  it("calls the caller's onSuccess with the logout response", async () => {
    const response = createSuccessResponse(null);
    mockLogout.mockResolvedValue(response);
    const onSuccess = vi.fn();

    const { result } = renderHook(() => useLogoutMutation({ onSuccess }), {
      wrapper: createQueryWrapper(queryClient),
    });
    await act(() => result.current.mutateAsync());

    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(onSuccess.mock.calls[0]?.[0]).toEqual(response);
  });

  it("calls the caller's onError with the ApiError when logout fails", async () => {
    mockLogout.mockRejectedValue(apiError);
    const onError = vi.fn();

    const { result } = renderHook(() => useLogoutMutation({ onError }), {
      wrapper: createQueryWrapper(queryClient),
    });

    await expect(act(() => result.current.mutateAsync())).rejects.toEqual(apiError);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0]?.[0]).toEqual(apiError);
  });

  it("leaves the ['me'] cache untouched on its own (AuthProvider wires the reset)", async () => {
    const user = createTestUser();
    seedCurrentUser(user);
    mockLogout.mockResolvedValue(createSuccessResponse(null));

    const { result } = renderHook(() => useLogoutMutation(), {
      wrapper: createQueryWrapper(queryClient),
    });
    await act(() => result.current.mutateAsync());

    expectCurrentUserUntouched(user);
  });
});
