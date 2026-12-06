import type { ReservationStatus } from "@/types/api";

/** Minimum lead time (in minutes) required before a reservation's scheduled time. */
export const RESERVATION_MIN_BUFFER_MINUTES = 30;

/** Maximum number of months in advance a reservation can be booked. */
export const RESERVATION_BOOKING_WINDOW_MONTHS = 2;

/** Canonical reservation status values used across the React app. */
export const RESERVATION_STATUSES = [
  "active",
  "canceled",
  "completed",
  "no-show",
] as const satisfies readonly ReservationStatus[];

/**
 * Hours after scheduledAt during which an owner may mark a reservation completed / no-show.
 * Mirrors backend RESERVATION_RESOLVE_GRACE_HOURS (constants/reservationRules.ts) — the server enforces it.
 */
export const RESERVATION_RESOLVE_GRACE_HOURS = 24;

/** Where "now" falls relative to a reservation's owner resolve window [scheduledAt, scheduledAt + grace). */
export const RESOLVE_WINDOW = {
  NOT_YET: "not-yet",
  OPEN: "open",
  CLOSED: "closed",
} as const;

export type ResolveWindow = (typeof RESOLVE_WINDOW)[keyof typeof RESOLVE_WINDOW];
