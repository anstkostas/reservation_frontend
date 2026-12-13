import { Role } from "@/constants";
import type { TagCategory } from "@/constants";

/** A single field-level validation error — mirrors `ValidationDetail` from the backend. */
export interface ApiErrorDetail {
  field: string;
  message: string;
  code?: string;
}

/** Normalized error shape thrown by `apiFetch` and produced by `normalizeApiError`. */
export interface ApiError {
  message: string;
  code?: string;
  details?: ApiErrorDetail[];
}

/** Possible statuses for a reservation — matches backend RESERVATION_STATUS constants and DB values. */
export type ReservationStatus = "active" | "canceled" | "completed" | "no-show";

/** Safe user shape returned by the API — matches backend UserOutput DTO. Password is never included. */
export interface User {
  id: string;
  firstname: string;
  lastname: string;
  email: string;
  role: Role;
}

/** A tag on a restaurant — the API sends the key; the label lives in the locale files under `tags.<key>`. */
export interface RestaurantTag {
  key: string;
  category: TagCategory;
}

/** Restaurant shape returned by the API — matches backend RestaurantOutput DTO. */
export interface Restaurant {
  id: string;
  name: string;
  description: string;
  address: string;
  phone: string;
  capacity: number;
  logoUrl: string;
  coverImageUrl: string;
  ownerId: string | null;
  /** 1–4, shown as €–€€€€. */
  priceLevel: number | null;
  website: string | null;
  tags: RestaurantTag[];
}

/**
 * Reservation shape returned by the API — matches backend ReservationOutput DTO.
 * The backend flattens joined relations: restaurant fields come as top-level strings,
 * customer comes as a nested object. scheduledAt is an ISO string on the wire (JSON serialization).
 */
export interface Reservation {
  id: string;
  scheduledAt: string;
  people: number;
  status: ReservationStatus;
  restaurantId: string;
  restaurantName: string | undefined;
  restaurantAddress: string | undefined;
  restaurantPhone: string | undefined;
  customerId: string;
  customer: Pick<User, "id" | "firstname" | "lastname" | "email"> | null;
}

/** A restaurant the customer has booked at least once (any status) — matches backend `BookedRestaurantOutput`. */
export interface BookedRestaurant {
  id: string;
  name: string;
}

/**
 * Owner-facing ("private") restaurant shape — matches backend RestaurantPrivateOutput DTO.
 * Unlike the public `Restaurant`, this exposes `address` + `phone` and returns `description`
 * as both locales ({ en, el }) so the owner edit form can pre-fill each language input.
 * `el` is null when no Greek translation exists.
 */
export interface RestaurantPrivate {
  id: string;
  name: string;
  description: { en: string; el: string | null };
  address: string;
  phone: string;
  capacity: number;
  logoUrl: string;
  coverImageUrl: string;
  ownerId: string | null;
}

/** Standard API envelope — wraps all successful responses from the backend. */
export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

/**
 * Pagination metadata on paginated list endpoints — matches backend `PageMeta`.
 * `nextCursor` is opaque: pass it back unread as `cursor`. It is `null` when `hasMore` is false.
 * `total` counts every row matching the filters (view + search + scope), ignoring the cursor.
 */
export interface PageMeta {
  nextCursor: string | null;
  hasMore: boolean;
  total: number;
}

/** Envelope of a paginated list endpoint — `data` is one page of items, `meta` says how to continue. */
export interface PaginatedResponse<T> extends ApiResponse<T[]> {
  meta: PageMeta;
}

/** Flattened shape every infinite list hook returns through `select`: all loaded items in order + the full count. */
export interface PagedList<T> {
  items: T[];
  total: number;
}
