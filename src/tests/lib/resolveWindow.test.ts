/**
 * Unit tests for getResolveWindow (src/features/reservations/resolveWindow.ts).
 * Type: unit (pure function — `now` injected, no timers or DOM).
 *
 * Covers: the four window boundaries — 1 ms before scheduledAt → not-yet, exactly scheduledAt →
 *   open, 24h − 1 ms → open, exactly 24h → closed.
 * Oracle: plan auto-resolve-stale-reservations.md D4/D10 — owners resolve within
 *   [scheduledAt, scheduledAt + 24h); grace written out here, not imported from the constant.
 */

import { RESOLVE_WINDOW } from "@/constants";
import { getResolveWindow } from "@/features/reservations/resolveWindow";

const HOUR_MS = 60 * 60 * 1000;
const GRACE_MS = 24 * HOUR_MS;
const SCHEDULED_AT = "2026-08-01T19:00:00.000Z";
const scheduledMs = new Date(SCHEDULED_AT).getTime();

describe("getResolveWindow", () => {
  it.each([
    ["1 ms before scheduledAt", -1, RESOLVE_WINDOW.NOT_YET],
    ["exactly at scheduledAt", 0, RESOLVE_WINDOW.OPEN],
    ["1 ms before the 24h deadline", GRACE_MS - 1, RESOLVE_WINDOW.OPEN],
    ["exactly at the 24h deadline", GRACE_MS, RESOLVE_WINDOW.CLOSED],
  ])("%s → %s", (_label, offsetMs, expected) => {
    expect(getResolveWindow(SCHEDULED_AT, new Date(scheduledMs + offsetMs))).toBe(expected);
  });
});
