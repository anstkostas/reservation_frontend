/**
 * Unit tests for the restaurants feature query hooks (features/restaurants/queries.ts).
 * Type: unit (hook) — feature api.ts mocked, real QueryClient per test.
 * Covers: useUnownedRestaurantsQuery (enabled fetch + select, key, disabled → no fetch, staleTime 5min,
 * retry off — regression-guard); useRestaurants (infinite query: first page without cursor + limit 24,
 * select → { items, total }, key ['restaurants','list',locale], fetchNextPage sends the previous nextCursor
 * and appends in order, hasMore false → no next page, a failed next page keeps page 1 + isFetchNextPageError +
 * the ApiError, language switch refetches); useRestaurant (fetch by id + select, key with id + locale, undefined/empty id → no fetch,
 * language switch refetches); useOwnRestaurantQuery (fetch + select, key ["restaurants","me"], language
 * switch does not refetch); useUpdateRestaurantMutation (payload forwarded, success invalidates the
 * ["restaurants"] prefix only, failure rejects and invalidates nothing).
 * Not yet covered: first-page error passthrough (rejected api → isError + same ApiError) for the four queries.
 * Possible expansions: staleTime/refetchOnWindowFocus inherited from app/queryClient.ts (app config, not
 * hook-level); cache reuse across two consumers of the same key.
 */
import { act, renderHook, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import type { QueryClient } from "@tanstack/react-query";
import i18n from "@/lib/i18n";
import {
  getOwnRestaurant,
  getRestaurant,
  getRestaurants,
  getUnownedRestaurants,
  updateOwnRestaurant,
  type UpdateRestaurantPayload,
} from "@/features/restaurants/api";
import {
  useOwnRestaurantQuery,
  useRestaurant,
  useRestaurants,
  useUnownedRestaurantsQuery,
  useUpdateRestaurantMutation,
} from "@/features/restaurants/queries";
import type {
  ApiError,
  ApiResponse,
  PageMeta,
  PaginatedResponse,
  Restaurant,
  RestaurantPrivate,
} from "@/types/api";
import {
  createSuccessResponse,
  createTestRestaurant,
  createTestRestaurantPrivate,
} from "@/tests/fixtures/builders";
import { createQueryWrapper, createTestQueryClient } from "@/tests/fixtures/queryWrapper";

vi.mock("@/features/restaurants/api", () => ({
  getUnownedRestaurants: vi.fn(),
  getRestaurants: vi.fn(),
  getRestaurant: vi.fn(),
  getOwnRestaurant: vi.fn(),
  updateOwnRestaurant: vi.fn(),
}));

const mockGetUnownedRestaurants = vi.mocked(getUnownedRestaurants);
const mockGetRestaurants = vi.mocked(getRestaurants);
const mockGetRestaurant = vi.mocked(getRestaurant);
const mockGetOwnRestaurant = vi.mocked(getOwnRestaurant);
const mockUpdateOwnRestaurant = vi.mocked(updateOwnRestaurant);

const FIVE_MINUTES_MS = 5 * 60 * 1000;

let queryClient: QueryClient;

/** One page of a paginated list: the shared success envelope plus the pagination `meta`. */
function createPageResponse(items: Restaurant[], meta: PageMeta): PaginatedResponse<Restaurant> {
  return { ...createSuccessResponse(items), meta };
}

/** Lets pending effects and microtasks settle so a "was not called" assertion is meaningful. */
async function flushPending(): Promise<void> {
  await act(async () => {});
}

beforeEach(() => {
  vi.clearAllMocks();
  queryClient = createTestQueryClient();
});

afterEach(async () => {
  queryClient.clear();
  await i18n.changeLanguage("en");
});

describe("useUnownedRestaurantsQuery", () => {
  it("fetches when enabled and returns the unwrapped restaurant list under ['unowned-restaurants']", async () => {
    const restaurants = [createTestRestaurant(), createTestRestaurant({ id: "restaurant-2" })];
    mockGetUnownedRestaurants.mockResolvedValue(createSuccessResponse(restaurants));

    const { result } = renderHook(() => useUnownedRestaurantsQuery({ enabled: true }), {
      wrapper: createQueryWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockGetUnownedRestaurants).toHaveBeenCalledTimes(1);
    expect(result.current.data).toEqual(restaurants);
    expect(
      queryClient.getQueryCache().find({ queryKey: ["unowned-restaurants"], exact: true })
    ).toBeDefined();
  });

  it("does not fetch while disabled", async () => {
    const { result } = renderHook(() => useUnownedRestaurantsQuery({ enabled: false }), {
      wrapper: createQueryWrapper(queryClient),
    });

    await flushPending();
    expect(mockGetUnownedRestaurants).not.toHaveBeenCalled();
    expect(result.current.fetchStatus).toBe("idle");
    expect(result.current.data).toBeUndefined();
  });

  it("keeps the list fresh for 5 minutes", async () => {
    mockGetUnownedRestaurants.mockResolvedValue(createSuccessResponse([createTestRestaurant()]));

    const { result } = renderHook(() => useUnownedRestaurantsQuery({ enabled: true }), {
      wrapper: createQueryWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const query = queryClient.getQueryCache().find({ queryKey: ["unowned-restaurants"] });
    // DATA_FLOW.md §Request lifecycle: useUnownedRestaurantsQuery staleTime = 5min.
    // staleTime is an observer option in TanStack v5, so read it from the mounted hook's observer.
    expect(query?.observers[0]?.options.staleTime).toBe(FIVE_MINUTES_MS);
  });

  it("does not retry a failed fetch", async () => {
    const apiError: ApiError = { message: "Server error" };
    mockGetUnownedRestaurants.mockRejectedValue(apiError);

    const { result } = renderHook(() => useUnownedRestaurantsQuery({ enabled: true }), {
      wrapper: createQueryWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    const query = queryClient.getQueryCache().find({ queryKey: ["unowned-restaurants"] });
    // regression-guard: not in spec — DATA_FLOW documents retry: false only for useCurrentUserQuery
    expect(query?.options.retry).toBe(false);
  });
});

describe("useRestaurants", () => {
  // Plan contract (cursor-pagination-migration-plan.md §API contract / §Phase 2): the client always sends
  // limit 24 for restaurants; the first page has no cursor; the next page's cursor is the previous page's
  // meta.nextCursor; hasMore false ends the list; the infinite list lives under ['restaurants','list',locale].
  const RESTAURANT_PAGE_SIZE = 24;

  it("requests the first page without a cursor and returns { items, total } under ['restaurants', 'list', <current language>]", async () => {
    const restaurants = [createTestRestaurant(), createTestRestaurant({ id: "restaurant-2" })];
    mockGetRestaurants.mockResolvedValue(
      createPageResponse(restaurants, { nextCursor: null, hasMore: false, total: 2 })
    );

    const { result } = renderHook(() => useRestaurants(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockGetRestaurants).toHaveBeenCalledTimes(1);
    expect(mockGetRestaurants.mock.calls[0]?.[0]).toEqual({ cursor: undefined, limit: RESTAURANT_PAGE_SIZE });
    expect(result.current.data).toEqual({ items: restaurants, total: 2 });
    expect(
      queryClient.getQueryCache().find({ queryKey: ["restaurants", "list", i18n.language], exact: true })
    ).toBeDefined();
  });

  it("fetches the next page with the previous page's nextCursor and appends its items in order", async () => {
    const firstPage = [createTestRestaurant({ id: "restaurant-1", name: "Alpha" })];
    const secondPage = [createTestRestaurant({ id: "restaurant-2", name: "Beta" })];
    mockGetRestaurants
      .mockResolvedValueOnce(createPageResponse(firstPage, { nextCursor: "cursor-after-alpha", hasMore: true, total: 2 }))
      .mockResolvedValueOnce(createPageResponse(secondPage, { nextCursor: null, hasMore: false, total: 2 }));

    const { result } = renderHook(() => useRestaurants(), {
      wrapper: createQueryWrapper(queryClient),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.hasNextPage).toBe(true);

    await act(() => result.current.fetchNextPage());

    await waitFor(() => expect(result.current.data?.items).toHaveLength(2));
    expect(mockGetRestaurants.mock.calls[1]?.[0]).toEqual({
      cursor: "cursor-after-alpha",
      limit: RESTAURANT_PAGE_SIZE,
    });
    expect(result.current.data).toEqual({ items: [...firstPage, ...secondPage], total: 2 });
  });

  it("reports no next page when the server says hasMore is false", async () => {
    mockGetRestaurants.mockResolvedValue(
      createPageResponse([createTestRestaurant()], { nextCursor: null, hasMore: false, total: 1 })
    );

    const { result } = renderHook(() => useRestaurants(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.hasNextPage).toBe(false);
  });

  it("keeps the loaded page and flags a next-page error when the next page fails", async () => {
    const firstPage = [createTestRestaurant({ id: "restaurant-1" })];
    const apiError: ApiError = { message: "Server error" };
    mockGetRestaurants
      .mockResolvedValueOnce(createPageResponse(firstPage, { nextCursor: "cursor-page-2", hasMore: true, total: 2 }))
      .mockRejectedValueOnce(apiError);

    const { result } = renderHook(() => useRestaurants(), {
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

  it("refetches under the new language key when the in-app language changes", async () => {
    mockGetRestaurants.mockResolvedValue(
      createPageResponse([createTestRestaurant()], { nextCursor: null, hasMore: false, total: 1 })
    );

    const { result } = renderHook(() => useRestaurants(), {
      wrapper: createQueryWrapper(queryClient),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    await act(() => i18n.changeLanguage("el"));

    await waitFor(() => expect(mockGetRestaurants).toHaveBeenCalledTimes(2));
    expect(
      queryClient.getQueryCache().find({ queryKey: ["restaurants", "list", "el"], exact: true })
    ).toBeDefined();
  });
});

describe("useRestaurant", () => {
  it("fetches the restaurant by id and returns it unwrapped under ['restaurants', id, <current language>]", async () => {
    const restaurant = createTestRestaurant({ id: "restaurant-42" });
    mockGetRestaurant.mockResolvedValue(createSuccessResponse(restaurant));

    const { result } = renderHook(() => useRestaurant("restaurant-42"), {
      wrapper: createQueryWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockGetRestaurant.mock.calls[0]?.[0]).toBe("restaurant-42");
    expect(result.current.data).toEqual(restaurant);
    expect(
      queryClient
        .getQueryCache()
        .find({ queryKey: ["restaurants", "restaurant-42", i18n.language], exact: true })
    ).toBeDefined();
  });

  it.each([
    ["undefined", undefined],
    ["an empty string", ""],
  ])("does not fetch when the id is %s", async (_label, id) => {
    const { result } = renderHook(() => useRestaurant(id), {
      wrapper: createQueryWrapper(queryClient),
    });

    await flushPending();
    expect(mockGetRestaurant).not.toHaveBeenCalled();
    expect(result.current.fetchStatus).toBe("idle");
  });

  it("refetches under the new language key when the in-app language changes", async () => {
    mockGetRestaurant.mockResolvedValue(createSuccessResponse(createTestRestaurant()));

    const { result } = renderHook(() => useRestaurant("restaurant-1"), {
      wrapper: createQueryWrapper(queryClient),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    await act(() => i18n.changeLanguage("el"));

    await waitFor(() => expect(mockGetRestaurant).toHaveBeenCalledTimes(2));
    expect(
      queryClient
        .getQueryCache()
        .find({ queryKey: ["restaurants", "restaurant-1", "el"], exact: true })
    ).toBeDefined();
  });
});

describe("useOwnRestaurantQuery", () => {
  it("fetches and returns the unwrapped private restaurant under ['restaurants', 'me']", async () => {
    const ownRestaurant = createTestRestaurantPrivate();
    mockGetOwnRestaurant.mockResolvedValue(createSuccessResponse(ownRestaurant));

    const { result } = renderHook(() => useOwnRestaurantQuery(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(ownRestaurant);
    expect(
      queryClient.getQueryCache().find({ queryKey: ["restaurants", "me"], exact: true })
    ).toBeDefined();
  });

  it("does not refetch when the in-app language changes (private shape carries both locales)", async () => {
    mockGetOwnRestaurant.mockResolvedValue(createSuccessResponse(createTestRestaurantPrivate()));

    const { result } = renderHook(() => useOwnRestaurantQuery(), {
      wrapper: createQueryWrapper(queryClient),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    await act(() => i18n.changeLanguage("el"));
    await flushPending();

    expect(mockGetOwnRestaurant).toHaveBeenCalledTimes(1);
  });
});

describe("useUpdateRestaurantMutation", () => {
  const payload: UpdateRestaurantPayload = {
    name: "Updated Restaurant",
    description: { en: "Updated description", el: "Ενημερωμένη περιγραφή" },
    address: "2 Test Street",
    phone: "1111111111",
    capacity: 12,
  };

  const restaurantsPrefixKeys = [
    ["restaurants", "me"],
    ["restaurants", "list", "en"],
    ["restaurants", "restaurant-1", "en"],
  ];
  const unrelatedKey = ["unowned-restaurants"];

  /** Seeds every cached view the mutation could touch, so invalidation can be observed per key. */
  function seedCache(): void {
    queryClient.setQueryData<ApiResponse<RestaurantPrivate>>(
      ["restaurants", "me"],
      createSuccessResponse(createTestRestaurantPrivate())
    );
    // The real list entry holds InfiniteData, but invalidation only depends on the key — any value seeds it.
    queryClient.setQueryData<ApiResponse<Restaurant[]>>(
      ["restaurants", "list", "en"],
      createSuccessResponse([createTestRestaurant()])
    );
    queryClient.setQueryData<ApiResponse<Restaurant>>(
      ["restaurants", "restaurant-1", "en"],
      createSuccessResponse(createTestRestaurant())
    );
    queryClient.setQueryData<ApiResponse<Restaurant[]>>(
      unrelatedKey,
      createSuccessResponse([createTestRestaurant()])
    );
  }

  it("sends the payload to updateOwnRestaurant", async () => {
    mockUpdateOwnRestaurant.mockResolvedValue(createSuccessResponse(createTestRestaurantPrivate()));

    const { result } = renderHook(() => useUpdateRestaurantMutation(), {
      wrapper: createQueryWrapper(queryClient),
    });
    await act(() => result.current.mutateAsync(payload));

    expect(mockUpdateOwnRestaurant).toHaveBeenCalledTimes(1);
    // TanStack v5 passes (variables, context) to mutationFn — assert on the variables only
    expect(mockUpdateOwnRestaurant.mock.calls[0]?.[0]).toEqual(payload);
  });

  it("invalidates every cached ['restaurants', ...] view on success, and nothing outside that prefix", async () => {
    mockUpdateOwnRestaurant.mockResolvedValue(createSuccessResponse(createTestRestaurantPrivate()));
    seedCache();

    const { result } = renderHook(() => useUpdateRestaurantMutation(), {
      wrapper: createQueryWrapper(queryClient),
    });
    await act(() => result.current.mutateAsync(payload));

    for (const key of restaurantsPrefixKeys) {
      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
    }
    expect(queryClient.getQueryState(unrelatedKey)?.isInvalidated).toBe(false);
  });

  it("rejects with the ApiError and invalidates nothing when the update fails", async () => {
    const apiError: ApiError = { message: "Validation failed" };
    mockUpdateOwnRestaurant.mockRejectedValue(apiError);
    seedCache();

    const { result } = renderHook(() => useUpdateRestaurantMutation(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await expect(act(() => result.current.mutateAsync(payload))).rejects.toEqual(apiError);
    for (const key of [...restaurantsPrefixKeys, unrelatedKey]) {
      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(false);
    }
  });
});
