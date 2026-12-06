import { RESERVATION_RESOLVE_GRACE_HOURS, RESOLVE_WINDOW, type ResolveWindow } from "@/constants";

const RESOLVE_GRACE_MS = RESERVATION_RESOLVE_GRACE_HOURS * 60 * 60 * 1000;

/**
 * Where `now` falls relative to the owner resolve window [scheduledAt, scheduledAt + grace).
 * Before it the guest hasn't arrived yet; after it the server auto-completes the booking.
 *
 * @param scheduledAt - ISO timestamp of the reservation
 * @param now - Current time (injectable for tests)
 * @returns NOT_YET before scheduledAt, OPEN inside the window, CLOSED at/after the deadline
 */
export function getResolveWindow(scheduledAt: string, now: Date = new Date()): ResolveWindow {
  const start = new Date(scheduledAt).getTime();
  const nowMs = now.getTime();
  if (nowMs < start) return RESOLVE_WINDOW.NOT_YET;
  if (nowMs < start + RESOLVE_GRACE_MS) return RESOLVE_WINDOW.OPEN;
  return RESOLVE_WINDOW.CLOSED;
}
