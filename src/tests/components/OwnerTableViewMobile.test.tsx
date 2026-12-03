/**
 * Component tests for OwnerTableViewMobile — the "Arriving soon" note per dashboard tab.
 * Type: component (RTL render, prop-driven — no hook mocking needed).
 *
 * Covers: a reservation that cannot be resolved yet (canUpdate → false) shows the
 *   "Arriving soon" note in the Active tab (showActions = true) and hides it in the
 *   History tab (showActions = false), matching the desktop table.
 * Not yet covered: resolve button clicks and their disabled state; empty-state message;
 *   date/time and guest-count formatting.
 * Oracle: TODO.md issue "mobile owner History tab can show Arriving soon" (the note belongs
 *   only next to the resolve actions, as on desktop); label "Arriving soon" from
 *   src/locales/en.json (ownerTableArrivingSoon).
 */

import { render, screen } from "@testing-library/react";
import { vi } from "vitest";
import { RESERVATION_STATUSES } from "@/constants";
import { OwnerTableViewMobile } from "@/features/reservations/components/OwnerTableViewMobile";
import { createTestReservation } from "@/tests/fixtures/builders";

const ARRIVING_SOON_LABEL = "Arriving soon";

// A future booking: the resolve window hasn't opened, so canUpdate is false.
const isNotYetResolvable = (): boolean => false;

describe("OwnerTableViewMobile — Arriving soon note", () => {
  it("shows the note in the Active tab for a booking that cannot be resolved yet", () => {
    render(
      <OwnerTableViewMobile
        reservations={[createTestReservation({ status: RESERVATION_STATUSES[0] })]}
        canUpdate={isNotYetResolvable}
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
        canUpdate={isNotYetResolvable}
        handleResolve={vi.fn()}
        resolveMutation={{ isPending: false }}
        showActions={false}
      />
    );

    expect(screen.queryByText(ARRIVING_SOON_LABEL)).not.toBeInTheDocument();
  });
});
