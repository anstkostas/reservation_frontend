/**
 * Component tests for OwnerTableViewMobile — the resolve-window note per dashboard tab.
 * Type: component (RTL render, prop-driven — no hook mocking needed).
 *
 * Covers: a reservation whose resolve window hasn't opened (getResolveWindow → not-yet) shows the
 *   "Arriving soon" note in the Active tab (showActions = true) and hides it in the
 *   History tab (showActions = false), matching the desktop table; a reservation whose window
 *   has closed (→ closed) shows "Auto-completing" and no resolve buttons.
 * Not yet covered: resolve button clicks and their disabled state; empty-state message;
 *   date/time and guest-count formatting.
 * Oracle: TODO.md issue "mobile owner History tab can show Arriving soon" (the note belongs
 *   only next to the resolve actions, as on desktop); label "Arriving soon" from
 *   src/locales/en.json (ownerTableArrivingSoon); "Auto-completing" (ownerTableAutoCompleting) and
 *   buttons only inside the window — plan auto-resolve-stale-reservations.md D10.
 */

import { render, screen } from "@testing-library/react";
import { vi } from "vitest";
import { RESERVATION_STATUSES, RESOLVE_WINDOW, type ResolveWindow } from "@/constants";
import { OwnerTableViewMobile } from "@/features/reservations/components/OwnerTableViewMobile";
import { createTestReservation } from "@/tests/fixtures/builders";

const ARRIVING_SOON_LABEL = "Arriving soon";
const AUTO_COMPLETING_LABEL = "Auto-completing";
const COMPLETE_BUTTON_LABEL = "Complete";

// A future booking: the resolve window hasn't opened yet.
const isNotYetResolvable = (): ResolveWindow => RESOLVE_WINDOW.NOT_YET;
// An active booking more than 24h past: the server will auto-complete it.
const isPastResolveWindow = (): ResolveWindow => RESOLVE_WINDOW.CLOSED;

describe("OwnerTableViewMobile — Arriving soon note", () => {
  it("shows the note in the Active tab for a booking that cannot be resolved yet", () => {
    render(
      <OwnerTableViewMobile
        reservations={[createTestReservation({ status: RESERVATION_STATUSES[0] })]}
        getResolveWindow={isNotYetResolvable}
        handleResolve={vi.fn()}
        resolveMutation={{ isPending: false }}
        showActions
      />
    );

    expect(screen.getByText(ARRIVING_SOON_LABEL)).toBeInTheDocument();
  });

  it("hides the note in the History tab for a future-dated canceled booking", () => {
    render(
      <OwnerTableViewMobile
        reservations={[createTestReservation({ status: RESERVATION_STATUSES[1] })]}
        getResolveWindow={isNotYetResolvable}
        handleResolve={vi.fn()}
        resolveMutation={{ isPending: false }}
        showActions={false}
      />
    );

    expect(screen.queryByText(ARRIVING_SOON_LABEL)).not.toBeInTheDocument();
  });

  it("shows Auto-completing and no resolve buttons once the resolve window has closed", () => {
    render(
      <OwnerTableViewMobile
        reservations={[createTestReservation({ status: RESERVATION_STATUSES[0] })]}
        getResolveWindow={isPastResolveWindow}
        handleResolve={vi.fn()}
        resolveMutation={{ isPending: false }}
        showActions
      />
    );

    expect(screen.getByText(AUTO_COMPLETING_LABEL)).toBeInTheDocument();
    expect(screen.queryByText(ARRIVING_SOON_LABEL)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: COMPLETE_BUTTON_LABEL })).not.toBeInTheDocument();
  });
});
