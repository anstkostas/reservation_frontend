import type { HistoryStatusFilter, ReservationView } from "@/constants";
import { apiFetch } from "@/lib/fetch";
import { toQueryString } from "@/lib/queryString";
import type { ApiResponse, BookedRestaurant, PaginatedResponse, Reservation, ReservationStatus } from "@/types/api";

/** Payload for creating a new reservation. */
interface CreateReservationPayload {
  scheduledAt: string;
  people: number;
}

/** Payload for updating an existing reservation — all fields optional (partial update). */
interface UpdateReservationPayload {
  scheduledAt?: string;
  people?: number;
}

/**
 * Params for one page of the customer's reservations. Omit `cursor` for the first page.
 * `restaurantId` narrows the list to one restaurant; a restaurant never booked just returns 0 rows.
 */
export interface GetMyReservationsParams {
  view: ReservationView;
  restaurantId?: string;
  cursor?: string;
  limit: number;
}

/**
 * Params for one page of the owner's reservations. Every filter is optional; omit `cursor` for the first page.
 * `from` (inclusive) / `to` (exclusive) are ISO instants and can't be combined with the to-resolve view;
 * `status` is only valid with the history view (the server returns 400 otherwise).
 */
export interface GetOwnerReservationsParams {
  view: ReservationView;
  search?: string;
  from?: string;
  to?: string;
  status?: HistoryStatusFilter;
  cursor?: string;
  limit: number;
}

/**
 * Fetches one page of the authenticated customer's reservations for one tab.
 *
 * Logic:
 * - Secure endpoint (requires cookie).
 * - The server filters by `view` (upcoming = active, soonest first; history = non-active, newest first)
 *   and, when given, by `restaurantId`.
 * - Cursor-paginated: pass the previous page's `meta.nextCursor` as `cursor` (opaque — never parsed here).
 *
 * @param {GetMyReservationsParams} params - Tab, optional restaurant, cursor (omit for the first page) and page size.
 * @returns {Promise<PaginatedResponse<Reservation>>} One page of reservations plus pagination meta.
 */
export function getMyReservations({
  view,
  restaurantId,
  cursor,
  limit,
}: GetMyReservationsParams): Promise<PaginatedResponse<Reservation>> {
  return apiFetch<PaginatedResponse<Reservation>>(
    `/reservations/my-reservations${toQueryString({ view, restaurantId, cursor, limit })}`
  );
}

/**
 * Fetches every restaurant the authenticated customer has ever booked (any status), sorted by name.
 *
 * Logic:
 * - Customer-only endpoint. Feeds the restaurant filter on My Reservations.
 * - Not paginated — the whole list comes in one response.
 *
 * @returns {Promise<ApiResponse<BookedRestaurant[]>>} The booked restaurants as `{ id, name }`.
 */
export function getMyBookedRestaurants(): Promise<ApiResponse<BookedRestaurant[]>> {
  return apiFetch<ApiResponse<BookedRestaurant[]>>("/reservations/my-reservations/restaurants");
}

/**
 * Cancels an active reservation.
 *
 * Logic:
 * - Soft delete, status update to 'canceled'.
 * - Only the customer who made the reservation can cancel it.
 *
 * @param {string} id - Reservation ID.
 * @returns {Promise<ApiResponse<null>>}
 */
export function cancelReservation(id: string): Promise<ApiResponse<null>> {
  return apiFetch<ApiResponse<null>>(`/reservations/${id}`, { method: "DELETE" });
}

/**
 * Modifies an existing reservation.
 *
 * Logic:
 * - Updates scheduledAt or party size.
 * - Triggers backend validation (availability check, 4-hour conflict rule).
 * - Only the customer who made the reservation can update this info.
 *
 * @param {string} id - Reservation ID.
 * @param {UpdateReservationPayload} data - Fields to update.
 * @returns {Promise<ApiResponse<Reservation>>} Updated reservation.
 */
export function updateReservation(id: string, data: UpdateReservationPayload): Promise<ApiResponse<Reservation>> {
  return apiFetch<ApiResponse<Reservation>>(`/reservations/${id}`, {
    method: "PUT",
    body: data,
  });
}

/**
 * Creates a new reservation at a specific restaurant.
 *
 * Logic:
 * - Transactional creation.
 * - Checks availability and per-customer 4-hour conflict rule before confirming.
 * - Availability is 1 reservation -> 1 table removed from restaurant's remaining tables.
 *
 * @param {string} restaurantId - Target restaurant.
 * @param {CreateReservationPayload} data - Reservation details.
 * @returns {Promise<ApiResponse<Reservation>>} New reservation details.
 */
export function createReservation(restaurantId: string, data: CreateReservationPayload): Promise<ApiResponse<Reservation>> {
  return apiFetch<ApiResponse<Reservation>>(`/reservations/restaurants/${restaurantId}`, {
    method: "POST",
    body: data,
  });
}

/**
 * Fetches one page of reservations for the owner's restaurant for one tab.
 *
 * Logic:
 * - Owner-only endpoint. Used in the Owner Dashboard.
 * - The server filters by `view`, by `search` (every word must match the customer's
 *   first name, last name or email), by the optional `from`/`to` range and history `status`,
 *   and sorts — the client never filters or sorts.
 * - Cursor-paginated: pass the previous page's `meta.nextCursor` as `cursor` (opaque — never parsed here).
 *
 * @param {GetOwnerReservationsParams} params - Tab, optional search / date range / status, cursor (omit for the first page) and page size.
 * @returns {Promise<PaginatedResponse<Reservation>>} One page of reservations plus pagination meta.
 */
export function getOwnerReservations({
  view,
  search,
  from,
  to,
  status,
  cursor,
  limit,
}: GetOwnerReservationsParams): Promise<PaginatedResponse<Reservation>> {
  return apiFetch<PaginatedResponse<Reservation>>(
    `/reservations/owner-reservations${toQueryString({ view, search, from, to, status, cursor, limit })}`
  );
}

/**
 * Updates the status of a reservation (Resolve/Decline).
 *
 * Logic:
 * - Restaurant owner's action to mark a reservation as 'completed' or 'no-show'.
 *
 * @param {string} id - Reservation ID.
 * @param {ReservationStatus} status - New status.
 * @returns {Promise<ApiResponse<Reservation>>} Updated reservation info.
 */
export function resolveReservation(id: string, status: ReservationStatus): Promise<ApiResponse<Reservation>> {
  return apiFetch<ApiResponse<Reservation>>(`/reservations/${id}/resolve`, {
    method: "POST",
    body: { status },
  });
}
