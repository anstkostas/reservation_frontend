/**
 * Component tests for features/reservations/pages/OwnerDashboard.tsx — the owner search length cap.
 * Type: component (RTL render + userEvent; useOwnerReservationsQuery and useResolveReservationMutation mocked).
 * Oracle: DOMAIN.md §Reservation lists — the owner search is capped at 100 characters (the backend rejects
 * longer terms with a 400). Asserted with the literal 100, not SEARCH_MAX_LENGTH, so a wrong constant fails.
 * Covers: the search input carries a 100-char maxLength; typing past 100 characters stops at 100.
 * Not yet covered: tabs and counts, loading / error views, debounced search wiring, resolve actions, table rendering.
 */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import i18n from "@/lib/i18n";
import OwnerDashboard from "@/features/reservations/pages/OwnerDashboard";
import { useOwnerReservationsQuery, useResolveReservationMutation } from "@/features/reservations/queries";

vi.mock("@/features/reservations/queries", () => ({
  useOwnerReservationsQuery: vi.fn(),
  useResolveReservationMutation: vi.fn(),
}));

/** From DOMAIN.md: "trimmed and capped at 100 characters". */
const DOMAIN_SEARCH_CAP = 100;

// The page reads only these fields. builders.ts has no typed builder for an infinite-query result
// (only createQuerySuccessResult for plain queries), so a minimal stub is cast to the hook's type.
const emptyOwnerReservationsResult = {
  data: { items: [], total: 0 },
  isLoading: false,
  error: null,
  isFetchNextPageError: false,
  hasNextPage: false,
  isFetchingNextPage: false,
  fetchNextPage: vi.fn(),
} as unknown as ReturnType<typeof useOwnerReservationsQuery>;

const idleResolveMutation = {
  mutateAsync: vi.fn(),
  isPending: false,
} as unknown as ReturnType<typeof useResolveReservationMutation>;

describe("OwnerDashboard search cap", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useOwnerReservationsQuery).mockReturnValue(emptyOwnerReservationsResult);
    vi.mocked(useResolveReservationMutation).mockReturnValue(idleResolveMutation);
  });

  function getSearchInput(): HTMLInputElement {
    return screen.getByPlaceholderText(i18n.t("ownerDashboardSearchHint"));
  }

  it("caps the search input at 100 characters", () => {
    render(<OwnerDashboard />);

    expect(getSearchInput()).toHaveAttribute("maxLength", String(DOMAIN_SEARCH_CAP));
  });

  it("stops accepting characters once 100 are typed", async () => {
    const user = userEvent.setup();
    render(<OwnerDashboard />);

    await user.type(getSearchInput(), "a".repeat(DOMAIN_SEARCH_CAP + 1));

    expect(getSearchInput()).toHaveValue("a".repeat(DOMAIN_SEARCH_CAP));
  });
});
