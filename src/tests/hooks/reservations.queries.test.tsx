/**
 * Unit tests for the reservations feature query hooks (features/reservations/queries.ts).
 * Type: unit (hook) — feature api.ts mocked, real QueryClient per test.
 * Covers: useMyReservationsQuery (per-tab infinite query: key ['my-reservations', view, restaurantId], first page
 * sends view + limit 50 without a cursor, select → { items, total }, fetchNextPage sends the previous nextCursor and
 * appends in order, hasMore false → no next page, a failed next page keeps page 1 + isFetchNextPageError + the
 * ApiError, rejected api → isError with the same ApiError, restaurantId forwarded on every page);
 * useMyBookedRestaurantsQuery (key ['my-reservations', 'restaurants'], envelope unwrapped, refreshed by a create);
 * useOwnerReservationsQuery (same, key ['owner-reservations', view, search, from, to, status], search forwarded
 * to the request and kept on the next page, from / to / status forwarded, previous rows kept while a new search
 * loads); useOwnerToResolveCountQuery (view=to-resolve + limit 1, data = meta.total, prefix key refreshed by a
 * resolve); useCancelReservationMutation (id forwarded, success invalidates every ['my-reservations', …] variant —
 * tabs, restaurant filter and the booked-restaurants list — only, failure invalidates nothing);
 * useUpdateReservationMutation (id split from the body — full and partial update, same invalidation scope);
 * useCreateReservationMutation (restaurantId split from the body, same invalidation scope);
 * useResolveReservationMutation (completed and no-show forwarded unchanged, success invalidates every
 * ['owner-reservations', …] list variant only, failure invalidates nothing).
 * Not yet covered: next-page failure (isFetchNextPageError) for useOwnerReservationsQuery — same shared
 * getNextCursor/toPagedList wiring as useMyReservationsQuery.
 * Possible expansions: staleTime/retry inherited from app/queryClient.ts (app config, not hook-level).
 */
import { act, renderHook, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import type { QueryClient, QueryKey } from "@tanstack/react-query";
import {
  cancelReservation,
  createReservation,
  getMyBookedRestaurants,
  getMyReservations,
  getOwnerReservations,
  resolveReservation,
  updateReservation,
} from "@/features/reservations/api";
import {
  useCancelReservationMutation,
  useCreateReservationMutation,
  useMyBookedRestaurantsQuery,
  useMyReservationsQuery,
  useOwnerReservationsQuery,
  useOwnerToResolveCountQuery,
  useResolveReservationMutation,
  useUpdateReservationMutation,
} from "@/features/reservations/queries";
import { RESERVATION_STATUSES, ReservationView } from "@/constants";
import type { ApiError, ApiResponse, BookedRestaurant, PaginatedResponse, Reservation } from "@/types/api";
import {
  createPageResponse,
  createSuccessResponse,
  createTestReservation,
} from "@/tests/fixtures/builders";
import { createQueryWrapper, createTestQueryClient } from "@/tests/fixtures/queryWrapper";

vi.mock("@/features/reservations/api", () => ({
  getMyReservations: vi.fn(),
  getMyBookedRestaurants: vi.fn(),
  cancelReservation: vi.fn(),
  updateReservation: vi.fn(),
  createReservation: vi.fn(),
  getOwnerReservations: vi.fn(),
  resolveReservation: vi.fn(),
}));

const mockGetMyReservations = vi.mocked(getMyReservations);
const mockGetMyBookedRestaurants = vi.mocked(getMyBookedRestaurants);
const mockCancelReservation = vi.mocked(cancelReservation);
const mockUpdateReservation = vi.mocked(updateReservation);
const mockCreateReservation = vi.mocked(createReservation);
const mockGetOwnerReservations = vi.mocked(getOwnerReservations);
const mockResolveReservation = vi.mocked(resolveReservation);

// Plan contract (cursor-pagination-migration-plan.md §API contract / §Phase 2) is the oracle for the wire
// values below: view is sent as "upcoming" | "history", the client always sends limit 50 for reservations,
// keys are ['my-reservations', view] and ['owner-reservations', view, search, from, to, status] (filters plan Phase 3.1).
const RESERVATION_PAGE_SIZE = 50;

// Every tab/search variant a user can have cached — mutations must invalidate all of them via the prefix.
const MY_LIST_KEYS: QueryKey[] = [
  ["my-reservations", "upcoming", undefined],
  ["my-reservations", "history", undefined],
  ["my-reservations", "history", "restaurant-a"],
  ["my-reservations", "restaurants"],
];
const OWNER_LIST_KEYS: QueryKey[] = [
  ["owner-reservations", "upcoming", undefined, undefined, undefined, undefined],
  ["owner-reservations", "history", "john", "2026-12-03T22:00:00.000Z", "2026-12-10T22:00:00.000Z", "no-show"],
];
const apiError: ApiError = { message: "Request failed" };

let queryClient: QueryClient;

/** A single, final page (`hasMore: false`) holding `items`. */
function createLastPage(items: Reservation[]): PaginatedResponse<Reservation> {
  return createPageResponse(items, { nextCursor: null, hasMore: false, total: items.length });
}

/** Seeds every view/search variant of both role lists so each mutation's invalidation scope can be observed per key. */
function seedBothLists(): void {
  // The real entries hold InfiniteData, but invalidation only depends on the key — any value seeds it.
  for (const key of [...MY_LIST_KEYS, ...OWNER_LIST_KEYS]) {
    queryClient.setQueryData<ApiResponse<Reservation[]>>(key, createSuccessResponse([createTestReservation()]));
  }
}

/** Reads, per seeded key, whether invalidateQueries marked it stale. */
function invalidationStates(keys: QueryKey[]): (boolean | undefined)[] {
  return keys.map((key) => queryClient.getQueryState(key)?.isInvalidated);
}

beforeEach(() => {
  vi.clearAllMocks();
  queryClient = createTestQueryClient();
});

afterEach(() => {
  queryClient.clear();
});

describe("useMyReservationsQuery", () => {
  it.each([
    ["upcoming", ReservationView.Upcoming],
    ["history", ReservationView.History],
  ])(
    "requests the first %s page without a cursor and returns { items, total } under ['my-reservations', view, undefined]",
    async (wireView, view) => {
      const reservations = [createTestReservation(), createTestReservation({ id: "reservation-2" })];
      mockGetMyReservations.mockResolvedValue(
        createPageResponse(reservations, { nextCursor: null, hasMore: false, total: 2 })
      );

      const { result } = renderHook(() => useMyReservationsQuery(view), {
        wrapper: createQueryWrapper(queryClient),
      });

      await waitFor(() => expect(result.current.isSuccess).toBe(true));
      expect(mockGetMyReservations).toHaveBeenCalledTimes(1);
      expect(mockGetMyReservations.mock.calls[0]?.[0]).toEqual({
        view: wireView,
        cursor: undefined,
        limit: RESERVATION_PAGE_SIZE,
      });
      expect(result.current.data).toEqual({ items: reservations, total: 2 });
      expect(
        queryClient.getQueryCache().find({ queryKey: ["my-reservations", wireView, undefined], exact: true })
      ).toBeDefined();
    }
  );

  it("fetches the next page with the previous page's nextCursor and appends its items in order", async () => {
    const firstPage = [createTestReservation({ id: "reservation-1" })];
    const secondPage = [createTestReservation({ id: "reservation-2" })];
    mockGetMyReservations
      .mockResolvedValueOnce(createPageResponse(firstPage, { nextCursor: "cursor-page-2", hasMore: true, total: 2 }))
      .mockResolvedValueOnce(createPageResponse(secondPage, { nextCursor: null, hasMore: false, total: 2 }));

    const { result } = renderHook(() => useMyReservationsQuery(ReservationView.Upcoming), {
      wrapper: createQueryWrapper(queryClient),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.hasNextPage).toBe(true);

    await act(() => result.current.fetchNextPage());

    await waitFor(() => expect(result.current.data?.items).toHaveLength(2));
    expect(mockGetMyReservations.mock.calls[1]?.[0]).toEqual({
      view: "upcoming",
      cursor: "cursor-page-2",
      limit: RESERVATION_PAGE_SIZE,
    });
    expect(result.current.data).toEqual({ items: [...firstPage, ...secondPage], total: 2 });
  });

  it("keeps the loaded page and flags a next-page error when the next page fails", async () => {
    const firstPage = [createTestReservation({ id: "reservation-1" })];
    mockGetMyReservations
      .mockResolvedValueOnce(createPageResponse(firstPage, { nextCursor: "cursor-page-2", hasMore: true, total: 2 }))
      .mockRejectedValueOnce(apiError);

    const { result } = renderHook(() => useMyReservationsQuery(ReservationView.Upcoming), {
      wrapper: createQueryWrapper(queryClient),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    // Read the flag before fetching so the hook re-renders when it flips (TanStack v5 tracked props).
    expect(result.current.isFetchNextPageError).toBe(false);

    await act(() => result.current.fetchNextPage());

    await waitFor(() => expect(result.current.isFetchNextPageError).toBe(true));
    expect(result.current.data?.items).toEqual(firstPage);
    expect(result.current.error).toBe(apiError);
  });

  it("reports no next page when the server says hasMore is false", async () => {
    mockGetMyReservations.mockResolvedValue(createLastPage([createTestReservation()]));

    const { result } = renderHook(() => useMyReservationsQuery(ReservationView.History), {
      wrapper: createQueryWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.hasNextPage).toBe(false);
  });

  it("surfaces a failed fetch as an error carrying the ApiError", async () => {
    mockGetMyReservations.mockRejectedValue(apiError);

    const { result } = renderHook(() => useMyReservationsQuery(ReservationView.Upcoming), {
      wrapper: createQueryWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toBe(apiError);
    expect(result.current.data).toBeUndefined();
  });

  it("forwards restaurantId on every page and caches under ['my-reservations', view, restaurantId]", async () => {
    // Oracle: reservation-list-filters plan Phase 4.2 / D13.
    mockGetMyReservations
      .mockResolvedValueOnce(
        createPageResponse([createTestReservation({ id: "reservation-1" })], {
          nextCursor: "cursor-page-2",
          hasMore: true,
          total: 2,
        })
      )
      .mockResolvedValueOnce(createLastPage([createTestReservation({ id: "reservation-2" })]));

    const { result } = renderHook(() => useMyReservationsQuery(ReservationView.History, "restaurant-a"), {
      wrapper: createQueryWrapper(queryClient),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    await act(() => result.current.fetchNextPage());
    await waitFor(() => expect(mockGetMyReservations).toHaveBeenCalledTimes(2));

    expect(mockGetMyReservations.mock.calls[0]?.[0]).toEqual({
      view: "history",
      restaurantId: "restaurant-a",
      cursor: undefined,
      limit: RESERVATION_PAGE_SIZE,
    });
    expect(mockGetMyReservations.mock.calls[1]?.[0]).toEqual({
      view: "history",
      restaurantId: "restaurant-a",
      cursor: "cursor-page-2",
      limit: RESERVATION_PAGE_SIZE,
    });
    expect(
      queryClient.getQueryCache().find({ queryKey: ["my-reservations", "history", "restaurant-a"], exact: true })
    ).toBeDefined();
  });
});

describe("useMyBookedRestaurantsQuery", () => {
  it("returns the unwrapped { id, name } list under ['my-reservations', 'restaurants']", async () => {
    // Oracle: plan Phase 4.1 / D13 — GET /my-reservations/restaurants → [{ id, name }], key under the list prefix.
    const restaurants: BookedRestaurant[] = [
      { id: "restaurant-a", name: "Alpha" },
      { id: "restaurant-b", name: "Beta" },
    ];
    mockGetMyBookedRestaurants.mockResolvedValue(createSuccessResponse(restaurants));

    const { result } = renderHook(() => useMyBookedRestaurantsQuery(), { wrapper: createQueryWrapper(queryClient) });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockGetMyBookedRestaurants).toHaveBeenCalledTimes(1);
    expect(result.current.data).toEqual(restaurants);
    expect(
      queryClient.getQueryCache().find({ queryKey: ["my-reservations", "restaurants"], exact: true })
    ).toBeDefined();
  });

  it("is refreshed by a successful create (prefix invalidation)", async () => {
    mockGetMyBookedRestaurants.mockResolvedValue(createSuccessResponse([]));
    mockCreateReservation.mockResolvedValue(createSuccessResponse(createTestReservation()));
    renderHook(() => useMyBookedRestaurantsQuery(), { wrapper: createQueryWrapper(queryClient) });
    await waitFor(() => expect(mockGetMyBookedRestaurants).toHaveBeenCalledTimes(1));

    const { result } = renderHook(() => useCreateReservationMutation(), { wrapper: createQueryWrapper(queryClient) });
    await act(() =>
      result.current.mutateAsync({ restaurantId: "restaurant-a", scheduledAt: "2026-12-20T19:00:00.000Z", people: 2 })
    );

    await waitFor(() => expect(mockGetMyBookedRestaurants).toHaveBeenCalledTimes(2));
  });
});

describe("useOwnerReservationsQuery", () => {
  it.each([
    ["with a search term", "john smi"],
    ["without a search term", undefined],
  ])(
    "requests the first page %s and caches it under ['owner-reservations', view, search, from, to, status]",
    async (_label, search) => {
      const reservations = [createTestReservation({ customerId: "customer-2" })];
      mockGetOwnerReservations.mockResolvedValue(
        createPageResponse(reservations, { nextCursor: null, hasMore: false, total: 1 })
      );

      const { result } = renderHook(
        () => useOwnerReservationsQuery({ view: ReservationView.Upcoming, search }),
        { wrapper: createQueryWrapper(queryClient) }
      );

      await waitFor(() => expect(result.current.isSuccess).toBe(true));
      expect(mockGetOwnerReservations).toHaveBeenCalledTimes(1);
      expect(mockGetOwnerReservations.mock.calls[0]?.[0]).toEqual({
        view: "upcoming",
        search,
        cursor: undefined,
        limit: RESERVATION_PAGE_SIZE,
      });
      expect(result.current.data).toEqual({ items: reservations, total: 1 });
      expect(
        queryClient
          .getQueryCache()
          .find({ queryKey: ["owner-reservations", "upcoming", search, undefined, undefined, undefined], exact: true })
      ).toBeDefined();
    }
  );

  it("forwards from / to / status and caches each filter combination under its own key", async () => {
    // Oracle: reservation-list-filters plan Phase 3.1 — key ['owner-reservations', view, search, from, to, status].
    mockGetOwnerReservations.mockResolvedValue(createPageResponse([], { nextCursor: null, hasMore: false, total: 0 }));
    const from = "2026-12-03T22:00:00.000Z";
    const to = "2026-12-10T22:00:00.000Z";

    const { result } = renderHook(
      () => useOwnerReservationsQuery({ view: ReservationView.History, search: undefined, from, to, status: "no-show" }),
      { wrapper: createQueryWrapper(queryClient) }
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockGetOwnerReservations.mock.calls[0]?.[0]).toEqual({
      view: "history",
      search: undefined,
      from,
      to,
      status: "no-show",
      cursor: undefined,
      limit: RESERVATION_PAGE_SIZE,
    });
    expect(
      queryClient
        .getQueryCache()
        .find({ queryKey: ["owner-reservations", "history", undefined, from, to, "no-show"], exact: true })
    ).toBeDefined();
  });

  it("fetches the next page with the previous nextCursor, keeping the same view and search", async () => {
    const firstPage = [createTestReservation({ id: "reservation-1" })];
    const secondPage = [createTestReservation({ id: "reservation-2" })];
    mockGetOwnerReservations
      .mockResolvedValueOnce(createPageResponse(firstPage, { nextCursor: "cursor-page-2", hasMore: true, total: 2 }))
      .mockResolvedValueOnce(createPageResponse(secondPage, { nextCursor: null, hasMore: false, total: 2 }));

    const { result } = renderHook(
      () => useOwnerReservationsQuery({ view: ReservationView.History, search: "john" }),
      { wrapper: createQueryWrapper(queryClient) }
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    // Reading hasNextPage also subscribes the hook to it (TanStack v5 tracked props): when page 2 lands it flips
    // to false, which re-renders the hook — without a tracked prop changing, result.current would stay stale.
    expect(result.current.hasNextPage).toBe(true);

    await act(() => result.current.fetchNextPage());

    await waitFor(() => expect(result.current.data?.items).toHaveLength(2));
    expect(mockGetOwnerReservations.mock.calls[1]?.[0]).toEqual({
      view: "history",
      search: "john",
      cursor: "cursor-page-2",
      limit: RESERVATION_PAGE_SIZE,
    });
    expect(result.current.data).toEqual({ items: [...firstPage, ...secondPage], total: 2 });
    expect(result.current.hasNextPage).toBe(false);
  });

  it("keeps showing the previous search's rows while a new search loads", async () => {
    const johnRows = [createTestReservation({ id: "reservation-john" })];
    const maryRows = [createTestReservation({ id: "reservation-mary" })];
    let resolveMaryPage: (page: PaginatedResponse<Reservation>) => void = () => {};
    mockGetOwnerReservations
      .mockResolvedValueOnce(createLastPage(johnRows))
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveMaryPage = resolve;
        })
      );

    const { result, rerender } = renderHook(
      ({ search }: { search: string | undefined }) =>
        useOwnerReservationsQuery({ view: ReservationView.Upcoming, search }),
      { initialProps: { search: "john" }, wrapper: createQueryWrapper(queryClient) }
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    rerender({ search: "mary" });

    await waitFor(() => expect(mockGetOwnerReservations).toHaveBeenCalledTimes(2));
    // Plan §Key gotchas: without keepPreviousData the table flashes empty on every debounced keystroke.
    expect(result.current.data?.items).toEqual(johnRows);
    expect(result.current.isPlaceholderData).toBe(true);

    await act(async () => {
      resolveMaryPage(createLastPage(maryRows));
    });

    await waitFor(() => expect(result.current.data?.items).toEqual(maryRows));
    expect(result.current.isPlaceholderData).toBe(false);
  });

  it("surfaces a failed fetch as an error carrying the ApiError", async () => {
    mockGetOwnerReservations.mockRejectedValue(apiError);

    const { result } = renderHook(
      () => useOwnerReservationsQuery({ view: ReservationView.Upcoming, search: undefined }),
      { wrapper: createQueryWrapper(queryClient) }
    );

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toBe(apiError);
    expect(result.current.data).toBeUndefined();
  });
});

describe("useOwnerToResolveCountQuery", () => {
  it("asks the to-resolve view for one row and returns its total, under the owner-reservations prefix", async () => {
    // Oracle: reservation-list-filters plan D7 / Phase 3.1 — badge = total of view=to-resolve, no search.
    mockGetOwnerReservations.mockResolvedValue(
      createPageResponse([createTestReservation()], { nextCursor: "next", hasMore: true, total: 4 })
    );

    const { result } = renderHook(() => useOwnerToResolveCountQuery(), { wrapper: createQueryWrapper(queryClient) });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockGetOwnerReservations).toHaveBeenCalledWith({ view: "to-resolve", limit: 1 });
    expect(result.current.data).toBe(4);
    expect(
      queryClient.getQueryCache().find({ queryKey: ["owner-reservations", "to-resolve-count"], exact: true })
    ).toBeDefined();
  });

  it("is refreshed by a successful resolve (prefix invalidation)", async () => {
    mockGetOwnerReservations.mockResolvedValue(createPageResponse([], { nextCursor: null, hasMore: false, total: 0 }));
    mockResolveReservation.mockResolvedValue(createSuccessResponse(createTestReservation()));
    renderHook(() => useOwnerToResolveCountQuery(), { wrapper: createQueryWrapper(queryClient) });
    await waitFor(() => expect(mockGetOwnerReservations).toHaveBeenCalledTimes(1));

    const { result } = renderHook(() => useResolveReservationMutation(), { wrapper: createQueryWrapper(queryClient) });
    await act(() => result.current.mutateAsync({ id: "reservation-1", status: "completed" }));

    await waitFor(() => expect(mockGetOwnerReservations).toHaveBeenCalledTimes(2));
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

    expect(invalidationStates(MY_LIST_KEYS)).toEqual([true, true, true, true]);
    expect(invalidationStates(OWNER_LIST_KEYS)).toEqual([false, false]);
  });

  it("rejects with the ApiError and invalidates nothing when the cancel fails", async () => {
    mockCancelReservation.mockRejectedValue(apiError);
    seedBothLists();

    const { result } = renderHook(() => useCancelReservationMutation(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await expect(act(() => result.current.mutateAsync("reservation-1"))).rejects.toEqual(apiError);
    expect(invalidationStates(MY_LIST_KEYS)).toEqual([false, false, false, false]);
    expect(invalidationStates(OWNER_LIST_KEYS)).toEqual([false, false]);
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

    expect(invalidationStates(MY_LIST_KEYS)).toEqual([true, true, true, true]);
    expect(invalidationStates(OWNER_LIST_KEYS)).toEqual([false, false]);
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
    expect(invalidationStates(MY_LIST_KEYS)).toEqual([false, false, false, false]);
    expect(invalidationStates(OWNER_LIST_KEYS)).toEqual([false, false]);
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

    expect(invalidationStates(MY_LIST_KEYS)).toEqual([true, true, true, true]);
    expect(invalidationStates(OWNER_LIST_KEYS)).toEqual([false, false]);
  });

  it("rejects with the ApiError and invalidates nothing when the booking fails", async () => {
    mockCreateReservation.mockRejectedValue(apiError);
    seedBothLists();

    const { result } = renderHook(() => useCreateReservationMutation(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await expect(act(() => result.current.mutateAsync(booking))).rejects.toEqual(apiError);
    expect(invalidationStates(MY_LIST_KEYS)).toEqual([false, false, false, false]);
    expect(invalidationStates(OWNER_LIST_KEYS)).toEqual([false, false]);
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

    expect(invalidationStates(OWNER_LIST_KEYS)).toEqual([true, true]);
    expect(invalidationStates(MY_LIST_KEYS)).toEqual([false, false, false, false]);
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
    expect(invalidationStates(OWNER_LIST_KEYS)).toEqual([false, false]);
    expect(invalidationStates(MY_LIST_KEYS)).toEqual([false, false, false, false]);
  });
});
