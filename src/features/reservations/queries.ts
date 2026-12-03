import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
  type UseInfiniteQueryResult,
  type UseMutationResult,
} from "@tanstack/react-query";
import { PAGE_SIZE, type ReservationView } from "@/constants";
import { getNextCursor, toPagedList } from "@/lib/pagedList";
import {
  getMyReservations,
  cancelReservation,
  updateReservation,
  createReservation,
  getOwnerReservations,
  resolveReservation,
} from "./api";
import type { ApiError, ApiResponse, PagedList, PaginatedResponse, Reservation, ReservationStatus } from "@/types/api";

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

/** Params for the owner's reservation list — one query per tab, optionally narrowed by a search term. */
export interface OwnerReservationsQueryParams {
  view: ReservationView;
  search: string | undefined;
}

/**
 * Infinite query for one tab of the logged-in customer's reservations.
 *
 * Logic:
 * - Query Key: `['my-reservations', view]` — one cache entry per tab. Customer mutations invalidate the
 *   `['my-reservations']` prefix, which refetches every tab (all loaded pages, in order).
 * - The server filters by `view` and sorts (upcoming soonest first, history newest first).
 * - Each page requests `PAGE_SIZE.RESERVATIONS` items; the cursor is the last page's opaque `meta.nextCursor`.
 * - Selection: flattens all loaded pages into `{ items, total }`.
 *
 * @param {ReservationView} view - The tab to load.
 * @returns {UseInfiniteQueryResult<PagedList<Reservation>, ApiError>} Loaded reservations, tab total and paging controls.
 */
export function useMyReservationsQuery(view: ReservationView): UseInfiniteQueryResult<PagedList<Reservation>, ApiError> {
  return useInfiniteQuery<PaginatedResponse<Reservation>, ApiError, PagedList<Reservation>, readonly unknown[], string | null>({
    queryKey: ["my-reservations", view],
    queryFn: ({ pageParam }) => getMyReservations({ view, cursor: pageParam ?? undefined, limit: PAGE_SIZE.RESERVATIONS }),
    initialPageParam: null,
    getNextPageParam: getNextCursor,
    select: toPagedList,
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
 * Infinite query for one tab of the owner's bookings, optionally filtered by a customer search.
 *
 * Logic:
 * - Query Key: `['owner-reservations', view, search]` — one cache entry per tab and search term. The resolve
 *   mutation invalidates the `['owner-reservations']` prefix, which refetches every view/search variant.
 * - The server filters by `view` + `search` and sorts — the dashboard never filters or sorts locally.
 * - `placeholderData: keepPreviousData` keeps the previous search's rows on screen while a new search
 *   loads, so the table doesn't flash empty on every debounced keystroke.
 * - Each page requests `PAGE_SIZE.RESERVATIONS` items; the cursor is the last page's opaque `meta.nextCursor`.
 * - Selection: flattens all loaded pages into `{ items, total }`.
 *
 * @param {OwnerReservationsQueryParams} params - The tab to load and the (already debounced, trimmed) search term.
 * @returns {UseInfiniteQueryResult<PagedList<Reservation>, ApiError>} Loaded reservations, tab total and paging controls.
 */
export function useOwnerReservationsQuery({
  view,
  search,
}: OwnerReservationsQueryParams): UseInfiniteQueryResult<PagedList<Reservation>, ApiError> {
  return useInfiniteQuery<PaginatedResponse<Reservation>, ApiError, PagedList<Reservation>, readonly unknown[], string | null>({
    queryKey: ["owner-reservations", view, search],
    queryFn: ({ pageParam }) =>
      getOwnerReservations({ view, search, cursor: pageParam ?? undefined, limit: PAGE_SIZE.RESERVATIONS }),
    initialPageParam: null,
    getNextPageParam: getNextCursor,
    select: toPagedList,
    placeholderData: keepPreviousData,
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
