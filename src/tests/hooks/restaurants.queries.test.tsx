/**
 * Unit tests for the restaurants feature query hooks (features/restaurants/queries.ts).
 * Type: unit (hook) — feature api.ts mocked, real QueryClient per test.
 * Covers: useUnownedRestaurantsQuery (enabled fetch + select, key, disabled → no fetch, staleTime 5min,
 * retry off — regression-guard); useRestaurants (fetch + select, locale-keyed key, language switch
 * refetches); useRestaurant (fetch by id + select, key with id + locale, undefined/empty id → no fetch,
 * language switch refetches); useOwnRestaurantQuery (fetch + select, key ["restaurants","me"], language
 * switch does not refetch); useUpdateRestaurantMutation (payload forwarded, success invalidates the
 * ["restaurants"] prefix only, failure rejects and invalidates nothing).
 * Not yet covered: query error passthrough (rejected api → isError + same ApiError) for the four queries.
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
import type { ApiError, ApiResponse, Restaurant, RestaurantPrivate } from "@/types/api";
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
  it("fetches and returns the unwrapped restaurant list under ['restaurants', <current language>]", async () => {
    const restaurants = [createTestRestaurant()];
    mockGetRestaurants.mockResolvedValue(createSuccessResponse(restaurants));

    const { result } = renderHook(() => useRestaurants(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(restaurants);
    expect(
      queryClient.getQueryCache().find({ queryKey: ["restaurants", i18n.language], exact: true })
    ).toBeDefined();
  });

  it("refetches under the new language key when the in-app language changes", async () => {
    mockGetRestaurants.mockResolvedValue(createSuccessResponse([createTestRestaurant()]));

    const { result } = renderHook(() => useRestaurants(), {
      wrapper: createQueryWrapper(queryClient),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    await act(() => i18n.changeLanguage("el"));

    await waitFor(() => expect(mockGetRestaurants).toHaveBeenCalledTimes(2));
    expect(
      queryClient.getQueryCache().find({ queryKey: ["restaurants", "el"], exact: true })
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
    ["restaurants", "en"],
    ["restaurants", "restaurant-1", "en"],
  ];
  const unrelatedKey = ["unowned-restaurants"];

  /** Seeds every cached view the mutation could touch, so invalidation can be observed per key. */
  function seedCache(): void {
    queryClient.setQueryData<ApiResponse<RestaurantPrivate>>(
      ["restaurants", "me"],
      createSuccessResponse(createTestRestaurantPrivate())
    );
    queryClient.setQueryData<ApiResponse<Restaurant[]>>(
      ["restaurants", "en"],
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
