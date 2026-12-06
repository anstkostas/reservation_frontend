/**
 * Component tests for features/reservations/pages/OwnerDashboard.tsx — the owner search length cap.
 * Type: component (RTL render + userEvent; useOwnerReservationsQuery and useResolveReservationMutation mocked).
 * Oracle: DOMAIN.md §Reservation lists — the owner search is capped at 100 characters (the backend rejects
 * longer terms with a 400). Asserted with the literal 100, not SEARCH_MAX_LENGTH, so a wrong constant fails.
 * Covers: the search input carries a 100-char maxLength; typing past 100 characters stops at 100.
 *   First-page error (oracle: TODO.md issue "owner dashboard error view hides the whole page"): header and
 *   search stay visible, the error shows inside the failing tab with a Retry that refetches that query, and
 *   a failed *next* page does not replace the tab.
 *   Refetch error (oracle: TODO.md issue "React: a failed background refetch hides a loaded table"): the
 *   loaded rows stay visible, an inline refresh note shows above them, and its Retry refetches the query.
 *   Resolve error toast (oracle: auto-resolve-stale-reservations plan §Phase 2 step 5 — the
 *   RESERVATION_OUTSIDE_RESOLVE_WINDOW message): the toast shows the localized per-code text, not the
 *   backend's English message.
 * Not yet covered: tabs and counts, loading view, History-tab error (Radix renders only the active tab),
 *   debounced search wiring, resolve success toast, table rendering.
 */
import { render, screen } from "@testing-library/react";
import { toast } from "sonner";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { ReservationView } from "@/constants";
import i18n from "@/lib/i18n";
import OwnerDashboard from "@/features/reservations/pages/OwnerDashboard";
import { useOwnerReservationsQuery, useResolveReservationMutation } from "@/features/reservations/queries";
import { createTestReservation } from "@/tests/fixtures/builders";

vi.mock("@/features/reservations/queries", () => ({
  useOwnerReservationsQuery: vi.fn(),
  useResolveReservationMutation: vi.fn(),
}));

// Only toast.promise is used by the page; capture its options to call the error formatter directly.
vi.mock("sonner", () => ({ toast: { promise: vi.fn() } }));

/** From DOMAIN.md: "trimmed and capped at 100 characters". */
const DOMAIN_SEARCH_CAP = 100;

// The page reads only these fields. builders.ts has no typed builder for an infinite-query result
// (only createQuerySuccessResult for plain queries), so a minimal stub is cast to the hook's type.
const emptyOwnerReservationsResult = {
  data: { items: [], total: 0 },
  isLoading: false,
  error: null,
  isLoadingError: false,
  isRefetchError: false,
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
      isLoadingError: true,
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

  it("shows the failing tab's label without a count, the loaded tab's with one", () => {
    mockActiveTabFailure();
    render(<OwnerDashboard />);

    // "Active (0)" would claim there are no reservations; the count is unknown.
    expect(screen.getByRole("tab", { name: i18n.t("ownerDashboardTabActiveNoCount") })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: i18n.t("ownerDashboardTabHistory", { count: 0 }) })).toBeInTheDocument();
  });

  it("does not replace the tab when only a next page failed", () => {
    // TanStack sets isLoadingError only when there is no data, so a next-page failure has it false.
    mockActiveTabFailure({ data: { items: [], total: 0 }, isLoadingError: false, isFetchNextPageError: true });
    render(<OwnerDashboard />);

    expect(
      screen.queryByText(i18n.t("reservationsLoadError", { message: NETWORK_ERROR.message }))
    ).not.toBeInTheDocument();
  });
});

describe("OwnerDashboard refetch error with loaded rows", () => {
  const NETWORK_ERROR = { message: "Network request failed" };
  const loadedReservation = createTestReservation({
    customer: { id: "customer-1", firstname: "Kept", lastname: "Row", email: "kept@example.com" },
  });

  /** The Active query has rows loaded, then a background refetch fails. Returns its refetch. */
  function mockActiveTabRefetchFailure(): ReturnType<typeof vi.fn> {
    const refetch = vi.fn();
    const refetchFailedResult = {
      ...emptyOwnerReservationsResult,
      data: { items: [loadedReservation], total: 1 },
      error: NETWORK_ERROR,
      isRefetchError: true,
      isFetching: false,
      refetch,
    } as unknown as ReturnType<typeof useOwnerReservationsQuery>;
    vi.mocked(useOwnerReservationsQuery).mockImplementation(({ view }) =>
      view === ReservationView.Upcoming ? refetchFailedResult : emptyOwnerReservationsResult
    );
    return refetch;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useResolveReservationMutation).mockReturnValue(idleResolveMutation);
  });

  it("keeps the loaded rows and shows the refresh note instead of the error view", () => {
    mockActiveTabRefetchFailure();
    render(<OwnerDashboard />);

    // Desktop and mobile layouts both render in jsdom (CSS hides one), so the row appears twice.
    expect(screen.getAllByText("kept@example.com").length).toBeGreaterThan(0);
    expect(screen.getByText(i18n.t("reservationsRefreshError", { message: NETWORK_ERROR.message }))).toBeInTheDocument();
    expect(
      screen.queryByText(i18n.t("reservationsLoadError", { message: NETWORK_ERROR.message }))
    ).not.toBeInTheDocument();
  });

  it("refetches the query when the note's Retry is clicked", async () => {
    const refetch = mockActiveTabRefetchFailure();
    const user = userEvent.setup();
    render(<OwnerDashboard />);

    await user.click(screen.getByRole("button", { name: i18n.t("errorRetry") }));

    expect(refetch).toHaveBeenCalledTimes(1);
  });
});

describe("OwnerDashboard resolve error toast", () => {
  // Inside the 24h resolve window, so the Complete buttons render.
  const resolvableReservation = createTestReservation({
    scheduledAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useOwnerReservationsQuery).mockImplementation(({ view }) =>
      view === ReservationView.Upcoming
        ? ({
            ...emptyOwnerReservationsResult,
            data: { items: [resolvableReservation], total: 1 },
          } as unknown as ReturnType<typeof useOwnerReservationsQuery>)
        : emptyOwnerReservationsResult
    );
    vi.mocked(useResolveReservationMutation).mockReturnValue(idleResolveMutation);
  });

  it("shows the localized message for the error code, not the backend's English text", async () => {
    const user = userEvent.setup();
    render(<OwnerDashboard />);

    // Desktop and mobile layouts both render in jsdom, so take the first Complete button.
    await user.click(screen.getAllByRole("button", { name: /Complete/ })[0]);

    const options = vi.mocked(toast.promise).mock.calls[0][1] as unknown as {
      error: (err: unknown) => string;
    };
    const message = options.error({
      message: "Reservations can only be resolved between their scheduled time and 24 hours after",
      code: "RESERVATION_OUTSIDE_RESOLVE_WINDOW",
    });

    expect(message).toBe(
      "This reservation can only be resolved within 24 hours of its scheduled time."
    );
  });
});
