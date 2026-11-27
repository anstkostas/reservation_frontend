/**
 * Unit tests for the reservations feature query hooks (features/reservations/queries.ts).
 * Type: unit (hook) — feature api.ts mocked, real QueryClient per test.
 * Covers: useMyReservationsQuery and useOwnerReservationsQuery (each: fetch + select → Reservation[]
 * under its key, rejected api → isError with the same ApiError); useCancelReservationMutation (id
 * forwarded, success invalidates ['my-reservations'] only, failure invalidates nothing);
 * useUpdateReservationMutation (id split from the body — full and partial update, success invalidates
 * ['my-reservations'] only, failure invalidates nothing); useCreateReservationMutation (restaurantId
 * split from the body, success invalidates ['my-reservations'] only, failure invalidates nothing);
 * useResolveReservationMutation (completed and no-show forwarded unchanged, success invalidates
 * ['owner-reservations'] only, failure invalidates nothing).
 * Not yet covered: none.
 * Possible expansions: staleTime/retry inherited from app/queryClient.ts (app config, not hook-level).
 */
import { act, renderHook, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import type { QueryClient } from "@tanstack/react-query";
import {
  cancelReservation,
  createReservation,
  getMyReservations,
  getOwnerReservations,
  resolveReservation,
  updateReservation,
} from "@/features/reservations/api";
import {
  useCancelReservationMutation,
  useCreateReservationMutation,
  useMyReservationsQuery,
  useOwnerReservationsQuery,
  useResolveReservationMutation,
  useUpdateReservationMutation,
} from "@/features/reservations/queries";
import { RESERVATION_STATUSES } from "@/constants";
import type { ApiError, ApiResponse, Reservation } from "@/types/api";
import { createSuccessResponse, createTestReservation } from "@/tests/fixtures/builders";
import { createQueryWrapper, createTestQueryClient } from "@/tests/fixtures/queryWrapper";

vi.mock("@/features/reservations/api", () => ({
  getMyReservations: vi.fn(),
  cancelReservation: vi.fn(),
  updateReservation: vi.fn(),
  createReservation: vi.fn(),
  getOwnerReservations: vi.fn(),
  resolveReservation: vi.fn(),
}));

const mockGetMyReservations = vi.mocked(getMyReservations);
const mockCancelReservation = vi.mocked(cancelReservation);
const mockUpdateReservation = vi.mocked(updateReservation);
const mockCreateReservation = vi.mocked(createReservation);
const mockGetOwnerReservations = vi.mocked(getOwnerReservations);
const mockResolveReservation = vi.mocked(resolveReservation);

const MY_RESERVATIONS_KEY = ["my-reservations"];
const OWNER_RESERVATIONS_KEY = ["owner-reservations"];
const apiError: ApiError = { message: "Request failed" };

let queryClient: QueryClient;

/** Seeds both role lists so each mutation's invalidation scope can be observed per key. */
function seedBothLists(): void {
  queryClient.setQueryData<ApiResponse<Reservation[]>>(
    MY_RESERVATIONS_KEY,
    createSuccessResponse([createTestReservation()])
  );
  queryClient.setQueryData<ApiResponse<Reservation[]>>(
    OWNER_RESERVATIONS_KEY,
    createSuccessResponse([createTestReservation()])
  );
}

/** Reads whether a seeded key was marked stale by invalidateQueries. */
function isInvalidated(key: string[]): boolean | undefined {
  return queryClient.getQueryState(key)?.isInvalidated;
}

beforeEach(() => {
  vi.clearAllMocks();
  queryClient = createTestQueryClient();
});

afterEach(() => {
  queryClient.clear();
});

describe("useMyReservationsQuery", () => {
  it("fetches and returns the unwrapped reservation list under ['my-reservations']", async () => {
    const reservations = [createTestReservation(), createTestReservation({ id: "reservation-2" })];
    mockGetMyReservations.mockResolvedValue(createSuccessResponse(reservations));

    const { result } = renderHook(() => useMyReservationsQuery(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockGetMyReservations).toHaveBeenCalledTimes(1);
    expect(result.current.data).toEqual(reservations);
    expect(
      queryClient.getQueryCache().find({ queryKey: MY_RESERVATIONS_KEY, exact: true })
    ).toBeDefined();
  });

  it("surfaces a failed fetch as an error carrying the ApiError", async () => {
    mockGetMyReservations.mockRejectedValue(apiError);

    const { result } = renderHook(() => useMyReservationsQuery(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toBe(apiError);
    expect(result.current.data).toBeUndefined();
  });
});

describe("useOwnerReservationsQuery", () => {
  it("fetches and returns the unwrapped reservation list under ['owner-reservations']", async () => {
    const reservations = [createTestReservation({ customerId: "customer-2" })];
    mockGetOwnerReservations.mockResolvedValue(createSuccessResponse(reservations));

    const { result } = renderHook(() => useOwnerReservationsQuery(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockGetOwnerReservations).toHaveBeenCalledTimes(1);
    expect(result.current.data).toEqual(reservations);
    expect(
      queryClient.getQueryCache().find({ queryKey: OWNER_RESERVATIONS_KEY, exact: true })
    ).toBeDefined();
  });

  it("surfaces a failed fetch as an error carrying the ApiError", async () => {
    mockGetOwnerReservations.mockRejectedValue(apiError);

    const { result } = renderHook(() => useOwnerReservationsQuery(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toBe(apiError);
    expect(result.current.data).toBeUndefined();
  });
});

describe("useCancelReservationMutation", () => {
  it("sends the reservation id to cancelReservation", async () => {
    mockCancelReservation.mockResolvedValue(createSuccessResponse(null));

    const { result } = renderHook(() => useCancelReservationMutation(), {
      wrapper: createQueryWrapper(queryClient),
    });
    await act(() => result.current.mutateAsync("reservation-7"));

    expect(mockCancelReservation).toHaveBeenCalledTimes(1);
    // TanStack v5 passes (variables, context) to a bare mutationFn — assert on the variables only
    expect(mockCancelReservation.mock.calls[0]?.[0]).toBe("reservation-7");
  });

  it("invalidates the customer list on success and leaves the owner list alone", async () => {
    mockCancelReservation.mockResolvedValue(createSuccessResponse(null));
    seedBothLists();

    const { result } = renderHook(() => useCancelReservationMutation(), {
      wrapper: createQueryWrapper(queryClient),
    });
    await act(() => result.current.mutateAsync("reservation-1"));

    expect(isInvalidated(MY_RESERVATIONS_KEY)).toBe(true);
    expect(isInvalidated(OWNER_RESERVATIONS_KEY)).toBe(false);
  });

  it("rejects with the ApiError and invalidates nothing when the cancel fails", async () => {
    mockCancelReservation.mockRejectedValue(apiError);
    seedBothLists();

    const { result } = renderHook(() => useCancelReservationMutation(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await expect(act(() => result.current.mutateAsync("reservation-1"))).rejects.toEqual(apiError);
    expect(isInvalidated(MY_RESERVATIONS_KEY)).toBe(false);
    expect(isInvalidated(OWNER_RESERVATIONS_KEY)).toBe(false);
  });
});

describe("useUpdateReservationMutation", () => {
  const scheduledAt = "2026-12-20T19:00:00.000Z";

  it("sends the id as a separate argument and only the changed fields as the body", async () => {
    mockUpdateReservation.mockResolvedValue(createSuccessResponse(createTestReservation()));

    const { result } = renderHook(() => useUpdateReservationMutation(), {
      wrapper: createQueryWrapper(queryClient),
    });
    await act(() => result.current.mutateAsync({ id: "reservation-3", scheduledAt, people: 4 }));

    expect(mockUpdateReservation).toHaveBeenCalledTimes(1);
    expect(mockUpdateReservation).toHaveBeenCalledWith("reservation-3", { scheduledAt, people: 4 });
  });

  it("supports a partial update — sends only the provided field", async () => {
    mockUpdateReservation.mockResolvedValue(createSuccessResponse(createTestReservation()));

    const { result } = renderHook(() => useUpdateReservationMutation(), {
      wrapper: createQueryWrapper(queryClient),
    });
    await act(() => result.current.mutateAsync({ id: "reservation-3", people: 6 }));

    expect(mockUpdateReservation).toHaveBeenCalledWith("reservation-3", { people: 6 });
  });

  it("invalidates the customer list on success and leaves the owner list alone", async () => {
    mockUpdateReservation.mockResolvedValue(createSuccessResponse(createTestReservation()));
    seedBothLists();

    const { result } = renderHook(() => useUpdateReservationMutation(), {
      wrapper: createQueryWrapper(queryClient),
    });
    await act(() => result.current.mutateAsync({ id: "reservation-1", people: 3 }));

    expect(isInvalidated(MY_RESERVATIONS_KEY)).toBe(true);
    expect(isInvalidated(OWNER_RESERVATIONS_KEY)).toBe(false);
  });

  it("rejects with the ApiError and invalidates nothing when the update fails", async () => {
    mockUpdateReservation.mockRejectedValue(apiError);
    seedBothLists();

    const { result } = renderHook(() => useUpdateReservationMutation(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await expect(
      act(() => result.current.mutateAsync({ id: "reservation-1", people: 3 }))
    ).rejects.toEqual(apiError);
    expect(isInvalidated(MY_RESERVATIONS_KEY)).toBe(false);
    expect(isInvalidated(OWNER_RESERVATIONS_KEY)).toBe(false);
  });
});

describe("useCreateReservationMutation", () => {
  const booking = {
    restaurantId: "restaurant-9",
    scheduledAt: "2026-12-21T20:00:00.000Z",
    people: 2,
  };

  it("sends the restaurantId as a separate argument and the booking fields as the body", async () => {
    mockCreateReservation.mockResolvedValue(createSuccessResponse(createTestReservation()));

    const { result } = renderHook(() => useCreateReservationMutation(), {
      wrapper: createQueryWrapper(queryClient),
    });
    await act(() => result.current.mutateAsync(booking));

    expect(mockCreateReservation).toHaveBeenCalledTimes(1);
    expect(mockCreateReservation).toHaveBeenCalledWith("restaurant-9", {
      scheduledAt: booking.scheduledAt,
      people: booking.people,
    });
  });

  it("invalidates the customer list on success and leaves the owner list alone", async () => {
    mockCreateReservation.mockResolvedValue(createSuccessResponse(createTestReservation()));
    seedBothLists();

    const { result } = renderHook(() => useCreateReservationMutation(), {
      wrapper: createQueryWrapper(queryClient),
    });
    await act(() => result.current.mutateAsync(booking));

    expect(isInvalidated(MY_RESERVATIONS_KEY)).toBe(true);
    expect(isInvalidated(OWNER_RESERVATIONS_KEY)).toBe(false);
  });

  it("rejects with the ApiError and invalidates nothing when the booking fails", async () => {
    mockCreateReservation.mockRejectedValue(apiError);
    seedBothLists();

    const { result } = renderHook(() => useCreateReservationMutation(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await expect(act(() => result.current.mutateAsync(booking))).rejects.toEqual(apiError);
    expect(isInvalidated(MY_RESERVATIONS_KEY)).toBe(false);
    expect(isInvalidated(OWNER_RESERVATIONS_KEY)).toBe(false);
  });
});

describe("useResolveReservationMutation", () => {
  // DOMAIN.md §Status values: an owner resolves an active reservation to `completed` or `no-show`
  const [, , completed, noShow] = RESERVATION_STATUSES;

  it.each([
    ["completed", completed],
    ["no-show (hyphenated, as the API expects)", noShow],
  ])("sends the id and status %s to resolveReservation unchanged", async (_label, status) => {
    mockResolveReservation.mockResolvedValue(createSuccessResponse(createTestReservation({ status })));

    const { result } = renderHook(() => useResolveReservationMutation(), {
      wrapper: createQueryWrapper(queryClient),
    });
    await act(() => result.current.mutateAsync({ id: "reservation-5", status }));

    expect(mockResolveReservation).toHaveBeenCalledTimes(1);
    expect(mockResolveReservation).toHaveBeenCalledWith("reservation-5", status);
  });

  it("invalidates the owner list on success and leaves the customer list alone", async () => {
    mockResolveReservation.mockResolvedValue(createSuccessResponse(createTestReservation()));
    seedBothLists();

    const { result } = renderHook(() => useResolveReservationMutation(), {
      wrapper: createQueryWrapper(queryClient),
    });
    await act(() => result.current.mutateAsync({ id: "reservation-1", status: completed }));

    expect(isInvalidated(OWNER_RESERVATIONS_KEY)).toBe(true);
    expect(isInvalidated(MY_RESERVATIONS_KEY)).toBe(false);
  });

  it("rejects with the ApiError and invalidates nothing when the resolve fails", async () => {
    mockResolveReservation.mockRejectedValue(apiError);
    seedBothLists();

    const { result } = renderHook(() => useResolveReservationMutation(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await expect(
      act(() => result.current.mutateAsync({ id: "reservation-1", status: noShow }))
    ).rejects.toEqual(apiError);
    expect(isInvalidated(OWNER_RESERVATIONS_KEY)).toBe(false);
    expect(isInvalidated(MY_RESERVATIONS_KEY)).toBe(false);
  });
});
