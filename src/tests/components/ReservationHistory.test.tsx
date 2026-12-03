/**
 * Component tests for features/reservations/pages/ReservationHistory.tsx — the first-page error view.
 * Type: component (RTL render + userEvent; useMyReservationsQuery mocked, ReservationDetailModal stubbed).
 * Oracle: TODO.md issue "customer reservations error view hides the whole page" — the title and the Book
 *   button stay visible, the error shows inside the failing tab, and Retry refetches that query.
 * Covers: Upcoming-tab first-page failure keeps the page chrome; Retry calls the failing query's refetch.
 * Not yet covered: History-tab error (Radix renders only the active tab), loading view, tab counts,
 *   empty states, card click → modal.
 */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";
import { ReservationView } from "@/constants";
import i18n from "@/lib/i18n";
import ReservationHistory from "@/features/reservations/pages/ReservationHistory";
import { useMyReservationsQuery } from "@/features/reservations/queries";

vi.mock("@/features/reservations/queries", () => ({
  useMyReservationsQuery: vi.fn(),
}));

// The modal pulls in mutation hooks and a form; this page test only cares about the list area.
vi.mock("@/features/reservations/components/ReservationDetailModal", () => ({
  ReservationDetailModal: () => null,
}));

const NETWORK_ERROR = { message: "Network request failed" };

// builders.ts has no typed builder for an infinite-query result, so minimal stubs are cast to the hook's type.
const emptyMyReservationsResult = {
  data: { items: [], total: 0 },
  isLoading: false,
  isFetching: false,
  error: null,
  isFetchNextPageError: false,
  hasNextPage: false,
  isFetchingNextPage: false,
  fetchNextPage: vi.fn(),
  refetch: vi.fn(),
} as unknown as ReturnType<typeof useMyReservationsQuery>;

/** The Upcoming query fails on its first page; History loads fine. Returns the failing query's refetch. */
function mockUpcomingTabFailure(): ReturnType<typeof vi.fn> {
  const refetch = vi.fn();
  const failingUpcomingResult = {
    ...emptyMyReservationsResult,
    data: undefined,
    error: NETWORK_ERROR,
    refetch,
  } as unknown as ReturnType<typeof useMyReservationsQuery>;
  vi.mocked(useMyReservationsQuery).mockImplementation((view) =>
    view === ReservationView.Upcoming ? failingUpcomingResult : emptyMyReservationsResult
  );
  return refetch;
}

function renderPage(): void {
  render(
    <MemoryRouter>
      <ReservationHistory />
    </MemoryRouter>
  );
}

describe("ReservationHistory first-page error", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("keeps the title and Book button visible and shows the error inside the tab", () => {
    mockUpcomingTabFailure();
    renderPage();

    expect(screen.getByRole("heading", { name: i18n.t("reservationHistoryTitle") })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: i18n.t("reservationHistoryBookButton") })).toBeInTheDocument();
    expect(screen.getByText(i18n.t("reservationsLoadError", { message: NETWORK_ERROR.message }))).toBeInTheDocument();
  });

  it("refetches the failing query when Retry is clicked", async () => {
    const refetch = mockUpcomingTabFailure();
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("button", { name: i18n.t("errorRetry") }));

    expect(refetch).toHaveBeenCalledTimes(1);
  });
});
