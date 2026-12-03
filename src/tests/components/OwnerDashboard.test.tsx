/**
 * Component tests for features/reservations/pages/OwnerDashboard.tsx — the owner search length cap.
 * Type: component (RTL render + userEvent; useOwnerReservationsQuery and useResolveReservationMutation mocked).
 * Oracle: DOMAIN.md §Reservation lists — the owner search is capped at 100 characters (the backend rejects
 * longer terms with a 400). Asserted with the literal 100, not SEARCH_MAX_LENGTH, so a wrong constant fails.
 * Covers: the search input carries a 100-char maxLength; typing past 100 characters stops at 100.
 *   First-page error (oracle: TODO.md issue "owner dashboard error view hides the whole page"): header and
 *   search stay visible, the error shows inside the failing tab with a Retry that refetches that query, and
 *   a failed *next* page does not replace the tab.
 * Not yet covered: tabs and counts, loading view, History-tab error (Radix renders only the active tab),
 *   debounced search wiring, resolve actions, table rendering.
 */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { ReservationView } from "@/constants";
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

describe("OwnerDashboard first-page error", () => {
  const NETWORK_ERROR = { message: "Network request failed" };

  /** The Active (upcoming) query fails; History loads fine. */
  function mockActiveTabFailure(overrides: Record<string, unknown> = {}): ReturnType<typeof vi.fn> {
    const refetch = vi.fn();
    const failingActiveResult = {
      ...emptyOwnerReservationsResult,
      data: undefined,
      error: NETWORK_ERROR,
      isFetching: false,
      refetch,
      ...overrides,
    } as unknown as ReturnType<typeof useOwnerReservationsQuery>;
    vi.mocked(useOwnerReservationsQuery).mockImplementation(({ view }) =>
      view === ReservationView.Upcoming ? failingActiveResult : emptyOwnerReservationsResult
    );
    return refetch;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useResolveReservationMutation).mockReturnValue(idleResolveMutation);
  });

  it("keeps the header and search visible and shows the error inside the tab", () => {
    mockActiveTabFailure();
    render(<OwnerDashboard />);

    expect(screen.getByRole("heading", { name: i18n.t("ownerDashboardTitle") })).toBeInTheDocument();
    expect(screen.getByPlaceholderText(i18n.t("ownerDashboardSearchHint"))).toBeInTheDocument();
    expect(screen.getByText(i18n.t("reservationsLoadError", { message: NETWORK_ERROR.message }))).toBeInTheDocument();
  });

  it("refetches the failing query when Retry is clicked", async () => {
    const refetch = mockActiveTabFailure();
    const user = userEvent.setup();
    render(<OwnerDashboard />);

    await user.click(screen.getByRole("button", { name: i18n.t("errorRetry") }));

    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("does not replace the tab when only a next page failed", () => {
    mockActiveTabFailure({ data: { items: [], total: 0 }, isFetchNextPageError: true });
    render(<OwnerDashboard />);

    expect(
      screen.queryByText(i18n.t("reservationsLoadError", { message: NETWORK_ERROR.message }))
    ).not.toBeInTheDocument();
  });
});
