/**
 * Page sizes the client always sends explicitly as `limit` (backend default 20, max 100).
 * - RESTAURANTS: 24 — image-heavy cards; divides evenly into the 2/3/4-column grid.
 * - RESERVATIONS: 50 — light rows; most users never need a second page.
 */
export const PAGE_SIZE = {
  RESTAURANTS: 24,
  RESERVATIONS: 50,
} as const;

/**
 * Server-side reservation tab filter (`view` query param).
 * - Upcoming: status `active` — includes past active reservations the owner has not resolved yet; soonest first.
 * - History: every non-active status; newest first.
 * The backend also accepts `all`, which this client never sends.
 */
export enum ReservationView {
  Upcoming = "upcoming",
  History = "history",
}
