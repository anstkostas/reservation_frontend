import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type UseInfiniteQueryResult,
  type UseMutationResult,
  type UseQueryResult,
} from "@tanstack/react-query";
import { PAGE_SIZE, ReservationView, type HistoryStatusFilter } from "@/constants";
import { getNextCursor, toPagedList } from "@/lib/pagedList";
import {
  getMyReservations,
  getMyBookedRestaurants,
  cancelReservation,
  updateReservation,
  createReservation,
  getOwnerReservations,
  resolveReservation,
} from "./api";
import type {
  ApiError,
  ApiResponse,
  BookedRestaurant,
  PagedList,
  PaginatedResponse,
  Reservation,
  ReservationStatus,
} from "@/types/api";

/** Variables for updating a reservation — id plus the fields to change. */
export interface UpdateReservationVariables {
  id: string;
  scheduledAt?: string;
  people?: number;
}

/** Variables for creating a new reservation. */
export interface CreateReservationVariables {
  restaurantId: string;
  scheduledAt: string;
  people: number;
}

/** Variables for resolving a reservation (owner action). */
export interface ResolveReservationVariables {
  id: string;
  status: ReservationStatus;
}

/**
 * Params for the owner's reservation list — one query per tab, optionally narrowed by a search term,
 * a `from` (inclusive) / `to` (exclusive) ISO range and, in History, a status.
 */
export interface OwnerReservationsQueryParams {
  view: ReservationView;
  search: string | undefined;
  from?: string;
  to?: string;
  status?: HistoryStatusFilter;
}

/**
 * Infinite query for one tab of the logged-in customer's reservations, optionally narrowed to one restaurant.
 *
 * Logic:
 * - Query Key: `['my-reservations', view, restaurantId]` — one cache entry per tab and restaurant, so a
 *   restaurant change starts from page 1. Customer mutations invalidate the `['my-reservations']` prefix,
 *   which refetches every variant (all loaded pages, in order).
 * - The server filters by `view` (and `restaurantId`) and sorts (upcoming soonest first, history newest first).
 * - `placeholderData: keepPreviousData` keeps the previous restaurant's cards on screen while the new
 *   selection loads, so the page doesn't drop back to its loading view on every pick.
 * - Each page requests `PAGE_SIZE.RESERVATIONS` items; the cursor is the last page's opaque `meta.nextCursor`.
 * - Selection: flattens all loaded pages into `{ items, total }`.
 *
 * @param {ReservationView} view - The tab to load.
 * @param {string | undefined} restaurantId - Only this restaurant's reservations; `undefined` = all restaurants.
 * @returns {UseInfiniteQueryResult<PagedList<Reservation>, ApiError>} Loaded reservations, tab total and paging controls.
 */
export function useMyReservationsQuery(
  view: ReservationView,
  restaurantId?: string
): UseInfiniteQueryResult<PagedList<Reservation>, ApiError> {
  return useInfiniteQuery<PaginatedResponse<Reservation>, ApiError, PagedList<Reservation>, readonly unknown[], string | null>({
    queryKey: ["my-reservations", view, restaurantId],
    queryFn: ({ pageParam }) =>
      getMyReservations({ view, restaurantId, cursor: pageParam ?? undefined, limit: PAGE_SIZE.RESERVATIONS }),
    initialPageParam: null,
    getNextPageParam: getNextCursor,
    select: toPagedList,
    placeholderData: keepPreviousData,
  });
}

/**
 * Every restaurant the logged-in customer has booked (any status), for the My Reservations restaurant filter.
 *
 * Logic:
 * - Query Key: `['my-reservations', 'restaurants']` — same prefix as the lists, so creating, updating or
 *   canceling a reservation also refreshes this list (a first booking at a new restaurant adds it).
 * - Selection: unwraps the envelope to the `{ id, name }[]` array (already sorted by name on the server).
 *
 * @returns {UseQueryResult<BookedRestaurant[], ApiError>} The customer's booked restaurants.
 */
export function useMyBookedRestaurantsQuery(): UseQueryResult<BookedRestaurant[], ApiError> {
  return useQuery<ApiResponse<BookedRestaurant[]>, ApiError, BookedRestaurant[]>({
    queryKey: ["my-reservations", "restaurants"],
    queryFn: getMyBookedRestaurants,
    select: (response) => response.data,
  });
}

/**
 * Mutation to cancel a reservation.
 *
 * Logic:
 * - On Success: Invalidates `['my-reservations']` to remove the canceled item without a full page reload.
 */
export function useCancelReservationMutation(): UseMutationResult<ApiResponse<null>, ApiError, string> {
  const queryClient = useQueryClient();

  return useMutation<ApiResponse<null>, ApiError, string>({
    mutationFn: cancelReservation,
    onSuccess: () => {
      // Invalidate the list to refetch updated status
      queryClient.invalidateQueries({ queryKey: ["my-reservations"] });
    },
  });
}

/**
 * Mutation to update reservation details.
 *
 * Logic:
 * - Expects an object `{ id, ...data }`.
 * - On Success: Invalidates `['my-reservations']` to reflect new time/date.
 */
export function useUpdateReservationMutation(): UseMutationResult<
  ApiResponse<Reservation>,
  ApiError,
  UpdateReservationVariables
> {
  const queryClient = useQueryClient();

  return useMutation<ApiResponse<Reservation>, ApiError, UpdateReservationVariables>({
    mutationFn: ({ id, ...data }) => updateReservation(id, data), // Expects object { id, scheduledAt, people }
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["my-reservations"] });
    },
  });
}

/**
 * Mutation to create a new reservation.
 *
 * Logic:
 * - Expects `{ restaurantId, ...data }`.
 * - On Success: Invalidates `['my-reservations']` so the new booking immediately appears in the customer's list.
 *
 * @returns {UseMutationResult}
 */
export function useCreateReservationMutation(): UseMutationResult<
  ApiResponse<Reservation>,
  ApiError,
  CreateReservationVariables
> {
  const queryClient = useQueryClient();

  return useMutation<ApiResponse<Reservation>, ApiError, CreateReservationVariables>({
    mutationFn: ({ restaurantId, ...data }) => createReservation(restaurantId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["my-reservations"] });
    },
  });
}

/**
 * Infinite query for one tab of the owner's bookings, optionally filtered by a customer search,
 * a date range and (History) a status.
 *
 * Logic:
 * - Query Key: `['owner-reservations', view, search, from, to, status]` — one cache entry per filter combination,
 *   so a filter change starts from page 1. The resolve mutation invalidates the `['owner-reservations']` prefix,
 *   which refetches every variant.
 * - The server filters and sorts — the dashboard never filters or sorts locally.
 * - `placeholderData: keepPreviousData` keeps the previous filter's rows on screen while a new one
 *   loads, so the table doesn't flash empty on every debounced keystroke or quick pick.
 * - Each page requests `PAGE_SIZE.RESERVATIONS` items; the cursor is the last page's opaque `meta.nextCursor`.
 * - Selection: flattens all loaded pages into `{ items, total }`.
 *
 * @param {OwnerReservationsQueryParams} params - The tab (view), the debounced search term and the optional range / status.
 * @returns {UseInfiniteQueryResult<PagedList<Reservation>, ApiError>} Loaded reservations, tab total and paging controls.
 */
export function useOwnerReservationsQuery({
  view,
  search,
  from,
  to,
  status,
}: OwnerReservationsQueryParams): UseInfiniteQueryResult<PagedList<Reservation>, ApiError> {
  return useInfiniteQuery<PaginatedResponse<Reservation>, ApiError, PagedList<Reservation>, readonly unknown[], string | null>({
    queryKey: ["owner-reservations", view, search, from, to, status],
    queryFn: ({ pageParam }) =>
      getOwnerReservations({ view, search, from, to, status, cursor: pageParam ?? undefined, limit: PAGE_SIZE.RESERVATIONS }),
    initialPageParam: null,
    getNextPageParam: getNextCursor,
    select: toPagedList,
    placeholderData: keepPreviousData,
  });
}

/**
 * Count of the owner's reservations that need resolving now (the server's `to-resolve` view), for the badge.
 *
 * Logic:
 * - Query Key: `['owner-reservations', 'to-resolve-count']` — same prefix, so a resolve refreshes the badge.
 * - Asks for one row and reads `meta.total`; no search, so the badge always counts everything.
 * - Loaded on page load only: `refetchOnWindowFocus: false` and no polling (D7).
 *
 * @returns {UseQueryResult<number, ApiError>} The number of reservations waiting to be resolved.
 */
export function useOwnerToResolveCountQuery(): UseQueryResult<number, ApiError> {
  return useQuery<PaginatedResponse<Reservation>, ApiError, number>({
    queryKey: ["owner-reservations", "to-resolve-count"],
    queryFn: () => getOwnerReservations({ view: ReservationView.ToResolve, limit: 1 }),
    select: (page) => page.meta.total,
    refetchOnWindowFocus: false,
  });
}

/**
 * Mutation for owners to resolve (complete/cancel) a reservation.
 *
 * Logic:
 * - On Success: Invalidates `['owner-reservations']` to update the list UI.
 *
 * @returns {UseMutationResult}
 */
export function useResolveReservationMutation(): UseMutationResult<
  ApiResponse<Reservation>,
  ApiError,
  ResolveReservationVariables
> {
  const queryClient = useQueryClient();

  return useMutation<ApiResponse<Reservation>, ApiError, ResolveReservationVariables>({
    mutationFn: ({ id, status }) => resolveReservation(id, status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["owner-reservations"] });
    },
  });
}
