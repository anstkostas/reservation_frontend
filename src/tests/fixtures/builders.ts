import type { UseQueryResult } from "@tanstack/react-query";
import { Role, RESERVATION_STATUSES } from "@/constants";
import type {
  ApiError,
  ApiResponse,
  PageMeta,
  PaginatedResponse,
  Reservation,
  Restaurant,
  RestaurantPrivate,
  User,
} from "@/types/api";

/**
 * Wraps a payload in the standard success envelope every feature `api.ts` function resolves with.
 * Used to build the resolved value of mocked api functions in hook tests.
 *
 * @param {T} data - The payload to place under `data`.
 * @returns {ApiResponse<T>} `{ success: true, data }`.
 */
export function createSuccessResponse<T>(data: T): ApiResponse<T> {
  return { success: true, data };
}

/**
 * One page of a paginated list: the shared success envelope plus the pagination `meta`.
 * Used as the resolved value of mocked paginated `api.ts` functions in infinite-query hook tests.
 *
 * @param {T[]} items - The page's rows, placed under `data`.
 * @param {PageMeta} meta - `nextCursor`, `hasMore` and `total` for this page.
 * @returns {PaginatedResponse<T>} `{ success: true, data: items, meta }`.
 */
export function createPageResponse<T>(items: T[], meta: PageMeta): PaginatedResponse<T> {
  return { ...createSuccessResponse(items), meta };
}

export function createTestUser(overrides: Partial<User> = {}): User {
  return {
    id: "user-1",
    firstname: "Test",
    lastname: "User",
    email: "test@example.com",
    role: Role.CUSTOMER,
    ...overrides,
  };
}

export function createTestRestaurant(overrides: Partial<Restaurant> = {}): Restaurant {
  return {
    id: "restaurant-1",
    name: "Test Restaurant",
    description: "Fixture restaurant",
    address: "1 Test Street",
    phone: "0000000000",
    capacity: 20,
    logoUrl: "/logo.png",
    coverImageUrl: "/cover.png",
    ownerId: null,
    priceLevel: null,
    website: null,
    tags: [],
    ...overrides,
  };
}

export function createTestReservation(overrides: Partial<Reservation> = {}): Reservation {
  return {
    id: "reservation-1",
    scheduledAt: "2026-05-01T19:00:00.000Z",
    people: 2,
    status: RESERVATION_STATUSES[0],
    restaurantId: "restaurant-1",
    restaurantName: "Test Restaurant",
    restaurantAddress: "1 Test Street",
    restaurantPhone: "0000000000",
    customerId: "customer-1",
    customer: {
      id: "customer-1",
      firstname: "Test",
      lastname: "Customer",
      email: "customer@example.com",
    },
    ...overrides,
  };
}

export function createTestRestaurantPrivate(
  overrides: Partial<RestaurantPrivate> = {}
): RestaurantPrivate {
  return {
    id: "restaurant-1",
    name: "Test Restaurant",
    description: { en: "A test restaurant", el: "Ένα δοκιμαστικό εστιατόριο" },
    address: "1 Test Street",
    phone: "0000000000",
    capacity: 5,
    logoUrl: "/logo.png",
    coverImageUrl: "/cover.png",
    ownerId: "owner-1",
    ...overrides,
  };
}

export function createQuerySuccessResult<TData>(
  data: TData
): UseQueryResult<TData, ApiError> {
  return {
    data,
    dataUpdatedAt: Date.now(),
    error: null,
    errorUpdatedAt: 0,
    failureCount: 0,
    failureReason: null,
    errorUpdateCount: 0,
    isError: false,
    isFetched: true,
    isFetchedAfterMount: true,
    isFetching: false,
    isInitialLoading: false,
    isLoading: false,
    isLoadingError: false,
    isPaused: false,
    isPending: false,
    isPlaceholderData: false,
    isRefetchError: false,
    isRefetching: false,
    isStale: false,
    isSuccess: true,
    refetch: async () => {
      throw new Error("refetch not implemented in test fixture");
    },
    status: "success",
    fetchStatus: "idle",
    promise: Promise.resolve(data),
    isEnabled: true,
  } as UseQueryResult<TData, ApiError>;
}
