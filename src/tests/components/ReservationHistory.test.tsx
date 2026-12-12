/**
 * Component tests for features/reservations/pages/ReservationHistory.tsx — the first-page error view.
 * Type: component (RTL render + userEvent; useMyReservationsQuery mocked, ReservationDetailModal stubbed).
 * Oracle: TODO.md issue "customer reservations error view hides the whole page" — the title and the Book
 *   button stay visible, the error shows inside the failing tab, and Retry refetches that query.
 * Covers: Upcoming-tab first-page failure keeps the page chrome; Retry calls the failing query's refetch.
 *   Refetch error (oracle: TODO.md issue "React: a failed background refetch hides a loaded table"): the
 *   loaded cards stay visible, an inline refresh note shows above them, and its Retry refetches the query.
 *   Restaurant filter (oracle: reservation-list-filters plan D13 / Phase 4.3): hidden with 0 or 1 booked
 *   restaurants, shown with 2; picking one passes its id to both tab queries; "All restaurants" clears it;
 *   a filtered empty tab shows the no-matches line instead of the "no upcoming reservations" empty state.
 * Not yet covered: History-tab error (Radix renders only the active tab), loading view, tab counts,
 *   unfiltered empty states, card click → modal.
 */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";
import { ReservationView } from "@/constants";
import i18n from "@/lib/i18n";
import ReservationHistory from "@/features/reservations/pages/ReservationHistory";
import { useMyBookedRestaurantsQuery, useMyReservationsQuery } from "@/features/reservations/queries";
import type { BookedRestaurant } from "@/types/api";
import { createQuerySuccessResult, createTestReservation, createTestRestaurant } from "@/tests/fixtures/builders";

vi.mock("@/features/reservations/queries", () => ({
  useMyReservationsQuery: vi.fn(),
  useMyBookedRestaurantsQuery: vi.fn(),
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
  isLoadingError: false,
  isRefetchError: false,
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
    isLoadingError: true,
    refetch,
  } as unknown as ReturnType<typeof useMyReservationsQuery>;
  vi.mocked(useMyReservationsQuery).mockImplementation((view) =>
    view === ReservationView.Upcoming ? failingUpcomingResult : emptyMyReservationsResult
  );
  return refetch;
}

/** Mocks the booked-restaurants list behind the restaurant filter. */
function mockBookedRestaurants(restaurants: BookedRestaurant[]): void {
  vi.mocked(useMyBookedRestaurantsQuery).mockReturnValue(createQuerySuccessResult(restaurants));
}

/** A `{ id, name }` pair taken from the typed restaurant builder. */
function bookedRestaurant(id: string, name: string): BookedRestaurant {
  const restaurant = createTestRestaurant({ id, name });
  return { id: restaurant.id, name: restaurant.name };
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
    mockBookedRestaurants([]);
  });

  it("keeps the title and Book button visible and shows the error inside the tab", () => {
    mockUpcomingTabFailure();
    renderPage();

    expect(screen.getByRole("heading", { name: i18n.t("reservationHistoryTitle") })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: i18n.t("reservationHistoryBookButton") })).toBeInTheDocument();
    expect(screen.getByText(i18n.t("reservationsLoadError", { message: NETWORK_ERROR.message }))).toBeInTheDocument();
  });

  it("shows the failing tab's label without a count, the loaded tab's with one", () => {
    mockUpcomingTabFailure();
    renderPage();

    // "Upcoming (0)" would claim there are no reservations; the count is unknown.
    expect(screen.getByRole("tab", { name: i18n.t("reservationHistoryTabUpcomingNoCount") })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: i18n.t("reservationHistoryTabHistory", { count: 0 }) })).toBeInTheDocument();
  });

  it("refetches the failing query when Retry is clicked", async () => {
    const refetch = mockUpcomingTabFailure();
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("button", { name: i18n.t("errorRetry") }));

    expect(refetch).toHaveBeenCalledTimes(1);
  });
});

/** The Upcoming query has cards loaded, then a background refetch fails. Returns its refetch. */
function mockUpcomingTabRefetchFailure(): ReturnType<typeof vi.fn> {
  const refetch = vi.fn();
  const refetchFailedResult = {
    ...emptyMyReservationsResult,
    data: { items: [createTestReservation({ restaurantName: "Kept Restaurant" })], total: 1 },
    error: NETWORK_ERROR,
    isRefetchError: true,
    refetch,
  } as unknown as ReturnType<typeof useMyReservationsQuery>;
  vi.mocked(useMyReservationsQuery).mockImplementation((view) =>
    view === ReservationView.Upcoming ? refetchFailedResult : emptyMyReservationsResult
  );
  return refetch;
}

describe("ReservationHistory refetch error with loaded cards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockBookedRestaurants([]);
  });

  it("keeps the loaded cards and shows the refresh note instead of the error view", () => {
    mockUpcomingTabRefetchFailure();
    renderPage();

    expect(screen.getByText("Kept Restaurant")).toBeInTheDocument();
    expect(screen.getByText(i18n.t("reservationsRefreshError", { message: NETWORK_ERROR.message }))).toBeInTheDocument();
    expect(
      screen.queryByText(i18n.t("reservationsLoadError", { message: NETWORK_ERROR.message }))
    ).not.toBeInTheDocument();
  });

  it("refetches the query when the note's Retry is clicked", async () => {
    const refetch = mockUpcomingTabRefetchFailure();
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("button", { name: i18n.t("errorRetry") }));

    expect(refetch).toHaveBeenCalledTimes(1);
  });
});

describe("ReservationHistory restaurant filter", () => {
  const alpha = bookedRestaurant("restaurant-a", "Alpha");
  const beta = bookedRestaurant("restaurant-b", "Beta");

  beforeAll(() => {
    // Radix Select uses pointer capture and scrollIntoView, which jsdom lacks.
    Element.prototype.hasPointerCapture ??= () => false;
    Element.prototype.releasePointerCapture ??= () => {};
    Element.prototype.scrollIntoView ??= () => {};
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useMyReservationsQuery).mockReturnValue(emptyMyReservationsResult);
  });

  /** Opens the restaurant Select and picks the option with this visible name. */
  async function pickRestaurant(user: ReturnType<typeof userEvent.setup>, optionName: string): Promise<void> {
    await user.click(screen.getByRole("combobox", { name: i18n.t("reservationHistoryFilterRestaurant") }));
    await user.click(await screen.findByRole("option", { name: optionName }));
  }

  it.each([
    ["no", []],
    ["one", [bookedRestaurant("restaurant-a", "Alpha")]],
  ])("is hidden when the customer has booked %s restaurant(s)", (_label, restaurants) => {
    mockBookedRestaurants(restaurants);
    renderPage();

    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("is shown with 'All restaurants' selected when the customer has booked two", () => {
    mockBookedRestaurants([alpha, beta]);
    renderPage();

    const select = screen.getByRole("combobox", { name: i18n.t("reservationHistoryFilterRestaurant") });
    expect(select).toHaveTextContent(i18n.t("reservationHistoryFilterAllRestaurants"));
    expect(useMyReservationsQuery).toHaveBeenCalledWith(ReservationView.Upcoming, undefined);
    expect(useMyReservationsQuery).toHaveBeenCalledWith(ReservationView.History, undefined);
  });

  it("passes the picked restaurant to both tab queries", async () => {
    mockBookedRestaurants([alpha, beta]);
    const user = userEvent.setup();
    renderPage();

    await pickRestaurant(user, "Beta");

    expect(useMyReservationsQuery).toHaveBeenCalledWith(ReservationView.Upcoming, beta.id);
    expect(useMyReservationsQuery).toHaveBeenCalledWith(ReservationView.History, beta.id);
  });

  it("clears the restaurant when 'All restaurants' is picked again", async () => {
    mockBookedRestaurants([alpha, beta]);
    const user = userEvent.setup();
    renderPage();
    await pickRestaurant(user, "Alpha");

    await pickRestaurant(user, i18n.t("reservationHistoryFilterAllRestaurants"));

    expect(vi.mocked(useMyReservationsQuery).mock.calls.slice(-2)).toEqual([
      [ReservationView.Upcoming, undefined],
      [ReservationView.History, undefined],
    ]);
  });

  it("shows the no-matches line instead of the empty state when the filtered tab is empty", async () => {
    mockBookedRestaurants([alpha, beta]);
    const user = userEvent.setup();
    renderPage();
    expect(screen.getByText(i18n.t("reservationHistoryEmptyUpcomingTitle"))).toBeInTheDocument();

    await pickRestaurant(user, "Alpha");

    expect(screen.getByText(i18n.t("reservationHistoryFilterNoMatches"))).toBeInTheDocument();
    expect(screen.queryByText(i18n.t("reservationHistoryEmptyUpcomingTitle"))).not.toBeInTheDocument();
  });
});
