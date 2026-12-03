import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type UseInfiniteQueryResult,
  type UseMutationResult,
  type UseQueryResult,
} from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { getUnownedRestaurants, getRestaurants, getRestaurant, getOwnRestaurant, updateOwnRestaurant, type UpdateRestaurantPayload } from "./api";
import { PAGE_SIZE } from "@/constants";
import { getNextCursor, toPagedList } from "@/lib/pagedList";
import type { ApiError, ApiResponse, PagedList, PaginatedResponse, Restaurant, RestaurantPrivate } from "@/types/api";

/**
 * Query to fetch unowned restaurants. Used in the SignupForm.
 *
 * Logic:
 * - Query Key: `['unowned-restaurants']`
 * - Enabled Status: Managed by the SignupForm's checkbox.
 * - Stale Time: 5 minutes.
 * - Selection: Returns `res.data`.
 *
 * @param {{ enabled: boolean }} params
 * @returns {UseQueryResult<Restaurant[]>}
 */
export function useUnownedRestaurantsQuery({
  enabled,
}: {
  enabled: boolean;
}): UseQueryResult<Restaurant[], ApiError> {
  return useQuery<ApiResponse<Restaurant[]>, ApiError, Restaurant[]>({
    queryKey: ["unowned-restaurants"],
    queryFn: getUnownedRestaurants,
    enabled,
    staleTime: 1000 * 60 * 5,
    retry: false,
    select: (res) => res.data,
  });
}

/**
 * Infinite query for the restaurant listing page (cursor-paginated, sorted by name on the server).
 *
 * Logic:
 * - Query Key: `['restaurants', 'list', locale]` — the `'list'` segment keeps this infinite query's cache
 *   entry from colliding with the detail (`['restaurants', id, locale]`) and own (`['restaurants', 'me']`) queries.
 * - Language switch changes the key → cache miss → refetch with updated Accept-Language header.
 * - Each page requests `PAGE_SIZE.RESTAURANTS` items; the next page's cursor is the last page's
 *   `meta.nextCursor` (opaque). `hasMore: false` → `null` → `hasNextPage` becomes false.
 * - Selection: flattens all loaded pages into `{ items, total }`.
 *
 * @returns {UseInfiniteQueryResult<PagedList<Restaurant>, ApiError>} Loaded restaurants, total count and paging controls.
 */
export function useRestaurants(): UseInfiniteQueryResult<PagedList<Restaurant>, ApiError> {
  const { i18n } = useTranslation();
  return useInfiniteQuery<PaginatedResponse<Restaurant>, ApiError, PagedList<Restaurant>, readonly unknown[], string | null>({
    queryKey: ["restaurants", "list", i18n.language],
    queryFn: ({ pageParam }) => getRestaurants({ cursor: pageParam ?? undefined, limit: PAGE_SIZE.RESTAURANTS }),
    initialPageParam: null,
    getNextPageParam: getNextCursor,
    select: toPagedList,
  });
}

/**
 * Query to fetch a single restaurant by ID.
 *
 * Logic:
 * - Query Key: `['restaurants', id, locale]`
 * - Enabled: Only runs if `id` is truthy.
 * - Language switch changes the key → cache miss → refetch with updated Accept-Language header.
 *
 * @param {string} id - Restaurant UUID.
 * @returns {UseQueryResult<Restaurant>} Restaurant details.
 */
export function useRestaurant(id: string | undefined): UseQueryResult<Restaurant, ApiError> {
  const { i18n } = useTranslation();
  return useQuery<ApiResponse<Restaurant>, ApiError, Restaurant>({
    queryKey: ["restaurants", id, i18n.language],
    queryFn: (ctx) => getRestaurant(ctx.queryKey[1] as string), // queryKey[1] is the id string
    enabled: !!id,
    select: (res) => res.data,
  });
}

/**
 * Query to fetch the authenticated owner's own restaurant (private shape) for the edit form.
 *
 * Logic:
 * - Query Key: `["restaurants", "me"]` — NOT locale-keyed: the private DTO always returns BOTH
 *   locales, so it does not vary with the UI language.
 * - Selection: returns `res.data`.
 *
 * @returns {UseQueryResult<RestaurantPrivate>}
 */
export function useOwnRestaurantQuery(): UseQueryResult<RestaurantPrivate, ApiError> {
  return useQuery<ApiResponse<RestaurantPrivate>, ApiError, RestaurantPrivate>({
    queryKey: ["restaurants", "me"],
    queryFn: getOwnRestaurant,
    select: (res) => res.data,
  });
}

/**
 * Mutation to update the owner's restaurant.
 *
 * Logic:
 * - On Success: invalidates the `["restaurants"]` key prefix — this covers the owner's own record
 *   (`["restaurants","me"]`), the public list (`["restaurants", "list", locale]`) and detail
 *   (`["restaurants", id, locale]`) so every cached view refetches with the new data.
 *
 * @returns {UseMutationResult}
 */
export function useUpdateRestaurantMutation(): UseMutationResult<
  ApiResponse<RestaurantPrivate>,
  ApiError,
  UpdateRestaurantPayload
> {
  const queryClient = useQueryClient();

  return useMutation<ApiResponse<RestaurantPrivate>, ApiError, UpdateRestaurantPayload>({
    mutationFn: updateOwnRestaurant,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["restaurants"] });
    },
  });
}
