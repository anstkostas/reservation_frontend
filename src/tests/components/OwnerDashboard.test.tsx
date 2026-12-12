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
 *   Filters (oracle: reservation-list-filters plan D2–D8, D10, D12 and Phase 3.9): Today sends today's local
 *   [midnight, next midnight) as from/to; Needs resolving sends view=to-resolve with no range; History status
 *   No-show sends status=no-show; the to-resolve badge shows the count (tab + quick pick) and hides at 0;
 *   Clear removes the params; filtered + empty → the no-matches text; ?tab=history&preset=last-7-days
 *   opens History with that range applied.
 *   Custom date range (oracle: plan D3, D14 + DECISIONS.md "owner custom range Apply", 2026-12-12): the
 *   calendar's weeks start on Monday; day clicks send nothing until Apply; Apply is disabled before a first day
 *   (regression-guard); Apply after one day sends that single day (regression-guard); Cancel discards the draft
 *   and closes the calendar; Apply after two days sends [first day's start, start of the day after the last).
 *   Phone sheet (oracle: plan D11, D3): the Filters button opens a sheet with the same quick picks; a pick
 *   inside it narrows the query; the button shows the active filter count (1 after Today, 2 for preset +
 *   status from the URL, none with no filter — the "(n)" format is a regression-guard); a custom range from
 *   the sheet's inline calendar narrows the query.
 *   Calendar edge cases (D3, D14): a range across two months; Greek UI → Greek day names, Monday first.
 *   Tab counts (DOMAIN.md: meta.total, not loaded rows); loading view while either first page loads
 *   (regression-guard). History-tab first-page error (opened via ?tab=history): error inside History,
 *   Upcoming keeps its count, Retry refetches History.
 *   Debounced search (pagination plan 2.7 + DOMAIN.md): trimmed term reaches both tabs only after the pause;
 *   whitespace-only → no search.
 *   Resolve actions (DOMAIN.md): Complete / No-show send completed / no-show; success toast = server message,
 *   localized fallback when empty (regression-guard).
 *   URL write-back (D9, D10): preset stored by name; custom range as local days with `to` inclusive; only the
 *   active tab's filter in the URL and each tab keeps its own; search never written.
 * Not yet covered: table rendering (owned by the OwnerTableView* tests).
 */
import { render, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { vi } from "vitest";
import { ReservationView } from "@/constants";
import i18n from "@/lib/i18n";
import OwnerDashboard from "@/features/reservations/pages/OwnerDashboard";
import {
  useOwnerReservationsQuery,
  useOwnerToResolveCountQuery,
  useResolveReservationMutation,
} from "@/features/reservations/queries";
import { createTestReservation } from "@/tests/fixtures/builders";

vi.mock("@/features/reservations/queries", () => ({
  useOwnerReservationsQuery: vi.fn(),
  // default: count not loaded → no badge (clearAllMocks keeps this factory implementation)
  useOwnerToResolveCountQuery: vi.fn(() => ({ data: undefined })),
  useResolveReservationMutation: vi.fn(),
}));

/** The page reads and writes its filters in the URL, so it needs a router. */
function renderDashboard(initialEntry = "/owner/dashboard") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <OwnerDashboard />
    </MemoryRouter>
  );
}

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
    renderDashboard();

    expect(getSearchInput()).toHaveAttribute("maxLength", String(DOMAIN_SEARCH_CAP));
  });

  it("stops accepting characters once 100 are typed", async () => {
    const user = userEvent.setup();
    renderDashboard();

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
    renderDashboard();

    expect(screen.getByRole("heading", { name: i18n.t("ownerDashboardTitle") })).toBeInTheDocument();
    expect(screen.getByPlaceholderText(i18n.t("ownerDashboardSearchHint"))).toBeInTheDocument();
    expect(screen.getByText(i18n.t("reservationsLoadError", { message: NETWORK_ERROR.message }))).toBeInTheDocument();
  });

  it("refetches the failing query when Retry is clicked", async () => {
    const refetch = mockActiveTabFailure();
    const user = userEvent.setup();
    renderDashboard();

    await user.click(screen.getByRole("button", { name: i18n.t("errorRetry") }));

    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("shows the failing tab's label without a count, the loaded tab's with one", () => {
    mockActiveTabFailure();
    renderDashboard();

    // "Active (0)" would claim there are no reservations; the count is unknown.
    expect(screen.getByRole("tab", { name: i18n.t("ownerDashboardTabActiveNoCount") })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: i18n.t("ownerDashboardTabHistory", { count: 0 }) })).toBeInTheDocument();
  });

  it("does not replace the tab when only a next page failed", () => {
    // TanStack sets isLoadingError only when there is no data, so a next-page failure has it false.
    mockActiveTabFailure({ data: { items: [], total: 0 }, isLoadingError: false, isFetchNextPageError: true });
    renderDashboard();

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
    renderDashboard();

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
    renderDashboard();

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
    renderDashboard();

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

describe("OwnerDashboard filters", () => {
  type OwnerQueryArgs = Parameters<typeof useOwnerReservationsQuery>[0];

  /** Local midnight `offsetDays` from today — the oracle for D3's local-day conversion. */
  function localMidnight(offsetDays: number): string {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays).toISOString();
  }

  /** The params of the latest render's query for one tab (the page calls Upcoming first, then History). */
  function latestArgs(tab: "upcoming" | "history"): OwnerQueryArgs {
    const calls = vi.mocked(useOwnerReservationsQuery).mock.calls;
    return calls[calls.length - (tab === "upcoming" ? 2 : 1)][0];
  }

  /** The tab's own view with neither end of a range sent. */
  function expectNoRange(args: OwnerQueryArgs, view: ReservationView): void {
    expect(args.view).toBe(view);
    expect(args.from).toBeUndefined();
    expect(args.to).toBeUndefined();
  }

  function mockToResolveCount(count: number | undefined): void {
    vi.mocked(useOwnerToResolveCountQuery).mockReturnValue({ data: count } as unknown as ReturnType<
      typeof useOwnerToResolveCountQuery
    >);
  }

  beforeAll(() => {
    // Radix Select uses pointer capture and scrollIntoView, which jsdom lacks.
    Element.prototype.hasPointerCapture ??= () => false;
    Element.prototype.releasePointerCapture ??= () => {};
    Element.prototype.scrollIntoView ??= () => {};
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useOwnerReservationsQuery).mockReturnValue(emptyOwnerReservationsResult);
    vi.mocked(useResolveReservationMutation).mockReturnValue(idleResolveMutation);
    mockToResolveCount(undefined);
  });

  it("starts with no range on either tab", () => {
    renderDashboard();

    expectNoRange(latestArgs("upcoming"), ReservationView.Upcoming);
    expectNoRange(latestArgs("history"), ReservationView.History);
  });

  it("Today on Upcoming sends today's local start as from and tomorrow's as to", async () => {
    const user = userEvent.setup();
    renderDashboard();

    await user.click(screen.getByRole("button", { name: i18n.t("ownerFilterToday") }));

    expect(latestArgs("upcoming")).toMatchObject({
      view: ReservationView.Upcoming,
      from: localMidnight(0),
      to: localMidnight(1),
    });
    expect(screen.getByRole("button", { name: i18n.t("ownerFilterToday") })).toHaveAttribute("aria-pressed", "true");
  });

  it("Needs resolving switches Upcoming to view=to-resolve with no range", async () => {
    const user = userEvent.setup();
    renderDashboard();

    await user.click(screen.getByRole("button", { name: i18n.t("ownerFilterToday") }));
    await user.click(screen.getByRole("button", { name: i18n.t("ownerFilterNeedsResolving") }));

    const args = latestArgs("upcoming");
    expect(args.view).toBe(ReservationView.ToResolve);
    expect(args.from).toBeUndefined();
    expect(args.to).toBeUndefined();
  });

  it("History status No-show sends status=no-show", async () => {
    const user = userEvent.setup();
    renderDashboard("/owner/dashboard?tab=history");

    await user.click(screen.getByRole("combobox", { name: i18n.t("ownerFilterStatus") }));
    await user.click(await screen.findByRole("option", { name: i18n.t("statusNoShow") }));

    expect(latestArgs("history")).toMatchObject({ view: ReservationView.History, status: "no-show" });
  });

  it("shows the to-resolve count on the Upcoming tab and on the Needs resolving pick", () => {
    mockToResolveCount(3);
    renderDashboard();

    expect(screen.getByRole("tab", { name: /3 to resolve/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: `${i18n.t("ownerFilterNeedsResolving")} 3` })).toBeInTheDocument();
  });

  it("hides the badge when nothing needs resolving", () => {
    mockToResolveCount(0);
    renderDashboard();

    expect(screen.queryByText(/to resolve/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: i18n.t("ownerFilterNeedsResolving") })).toBeInTheDocument();
  });

  it("Clear removes the range again", async () => {
    const user = userEvent.setup();
    renderDashboard();

    await user.click(screen.getByRole("button", { name: i18n.t("ownerFilterToday") }));
    // the bar's Clear (the empty-state Clear also shows here because the mocked list is empty)
    await user.click(screen.getAllByRole("button", { name: i18n.t("ownerFilterClear") })[0]);

    expectNoRange(latestArgs("upcoming"), ReservationView.Upcoming);
  });

  it("filtered and empty → the no-matches message instead of the empty table text", async () => {
    const user = userEvent.setup();
    renderDashboard();
    expect(screen.queryByText(i18n.t("ownerFilterNoMatches"))).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: i18n.t("ownerFilterToday") }));

    expect(screen.getByText(i18n.t("ownerFilterNoMatches"))).toBeInTheDocument();
    expect(screen.queryByText(i18n.t("ownerDashboardNoReservations"))).not.toBeInTheDocument();
  });

  it("?tab=history&preset=last-7-days opens History with the last 7 days applied", () => {
    renderDashboard("/owner/dashboard?tab=history&preset=last-7-days");

    expect(screen.getByRole("tab", { name: /History/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("button", { name: i18n.t("ownerFilterLast7Days") })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(latestArgs("history")).toMatchObject({ from: localMidnight(-6), to: localMidnight(1) });
  });

  it("ignores an unknown preset in the URL", () => {
    renderDashboard("/owner/dashboard?tab=history&preset=next-year");

    expectNoRange(latestArgs("history"), ReservationView.History);
  });
});

/** Params of the latest Upcoming query (the page calls Upcoming first, then History, on every render). */
function latestUpcomingArgs(): Parameters<typeof useOwnerReservationsQuery>[0] {
  const calls = vi.mocked(useOwnerReservationsQuery).mock.calls;
  return calls[calls.length - 2][0];
}

/** Local midnight of `day` in the current month — D3's "start of the day" in the browser's time zone. */
function localDayThisMonth(day: number): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), day);
}

/**
 * The calendar's button for one date. Shadcn's CalendarDayButton tags it with data-day = toLocaleDateString();
 * the enclosing cell has its own ISO data-day, hence the `button` selector.
 */
function getDayButton(date: Date): HTMLElement {
  const button = document.querySelector<HTMLElement>(`button[data-day="${date.toLocaleDateString()}"]`);
  if (!button) throw new Error(`No calendar day button for ${date.toDateString()}`);
  return button;
}

describe("OwnerDashboard custom date range", () => {
  async function openCalendar(user: ReturnType<typeof userEvent.setup>): Promise<void> {
    await user.click(screen.getByRole("button", { name: i18n.t("ownerFilterDateRange") }));
    await screen.findByRole("grid");
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useOwnerReservationsQuery).mockReturnValue(emptyOwnerReservationsResult);
    vi.mocked(useResolveReservationMutation).mockReturnValue(idleResolveMutation);
  });

  it("weeks in the calendar start on Monday", async () => {
    const user = userEvent.setup();
    renderDashboard();

    await openCalendar(user);

    // D14: week starts Monday — the grid's first cell (top-left) is a Monday. The weekday header row is
    // hidden from the accessibility tree, so read the day button's label ("Monday, November 30th, 2026").
    const firstCell = within(screen.getByRole("grid")).getAllByRole("gridcell")[0];
    expect(within(firstCell).getByRole("button")).toHaveAccessibleName(/^Monday,/);
  });

  it("day clicks send nothing until Apply is pressed", async () => {
    const user = userEvent.setup();
    renderDashboard();

    await openCalendar(user);
    await user.click(getDayButton(localDayThisMonth(10)));
    await user.click(getDayButton(localDayThisMonth(12)));

    // developer decision 2026-12-12 (DECISIONS.md › owner custom range Apply): the range is a draft until Apply
    expect(latestUpcomingArgs().from).toBeUndefined();
    expect(latestUpcomingArgs().to).toBeUndefined();
  });

  it("Apply is disabled until a first day is picked", async () => {
    const user = userEvent.setup();
    renderDashboard();

    await openCalendar(user);

    // regression-guard: not in spec — nothing to apply without a day
    expect(screen.getByRole("button", { name: i18n.t("ownerFilterApply") })).toBeDisabled();
  });

  it("Apply after a single day sends that day as [its start, the next day's start)", async () => {
    const user = userEvent.setup();
    renderDashboard();

    await openCalendar(user);
    await user.click(getDayButton(localDayThisMonth(10)));
    await user.click(screen.getByRole("button", { name: i18n.t("ownerFilterApply") }));

    // regression-guard: not in spec — what Apply after one click means; the one-day → [start, next start)
    // conversion is D3
    expect(latestUpcomingArgs()).toMatchObject({
      view: ReservationView.Upcoming,
      from: localDayThisMonth(10).toISOString(),
      to: localDayThisMonth(11).toISOString(),
    });
  });

  it("Cancel discards the picked days and closes the calendar", async () => {
    const user = userEvent.setup();
    renderDashboard();

    await openCalendar(user);
    await user.click(getDayButton(localDayThisMonth(10)));
    await user.click(getDayButton(localDayThisMonth(12)));
    await user.click(screen.getByRole("button", { name: i18n.t("cancelButton") }));

    // developer decision 2026-12-12: Cancel drops the draft — nothing sent, the trigger keeps its empty label
    expect(latestUpcomingArgs().from).toBeUndefined();
    expect(screen.queryByRole("grid")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: i18n.t("ownerFilterDateRange") })).toBeInTheDocument();
  });

  it("Apply completes the range: from = first day's start, to = start of the day after the last", async () => {
    const user = userEvent.setup();
    renderDashboard();

    await openCalendar(user);
    await user.click(getDayButton(localDayThisMonth(10)));
    await user.click(getDayButton(localDayThisMonth(12)));
    await user.click(screen.getByRole("button", { name: i18n.t("ownerFilterApply") }));

    // D3: the last day is included, so `to` is the next day's local midnight (exclusive)
    expect(latestUpcomingArgs()).toMatchObject({
      view: ReservationView.Upcoming,
      from: localDayThisMonth(10).toISOString(),
      to: localDayThisMonth(13).toISOString(),
    });
  });
});

describe("OwnerDashboard phone filter sheet", () => {
  /** Opens the bottom sheet through the phone "Filters" button and returns it. */
  async function openSheet(user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> {
    await user.click(screen.getByRole("button", { name: i18n.t("ownerFilterButton") }));
    return screen.findByRole("dialog", { name: i18n.t("ownerFilterButton") });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useOwnerReservationsQuery).mockReturnValue(emptyOwnerReservationsResult);
    vi.mocked(useResolveReservationMutation).mockReturnValue(idleResolveMutation);
  });

  it("the Filters button opens a sheet holding the same quick picks", async () => {
    const user = userEvent.setup();
    renderDashboard();

    const sheet = await openSheet(user);

    expect(within(sheet).getByRole("button", { name: i18n.t("ownerFilterToday") })).toBeInTheDocument();
    expect(within(sheet).getByRole("button", { name: i18n.t("ownerFilterNeedsResolving") })).toBeInTheDocument();
  });

  it("a quick pick made in the sheet narrows the query, and the button then counts 1 filter", async () => {
    const user = userEvent.setup();
    renderDashboard();

    const sheet = await openSheet(user);
    await user.click(within(sheet).getByRole("button", { name: i18n.t("ownerFilterToday") }));

    // D3: Today = [today's local midnight, tomorrow's)
    expect(latestUpcomingArgs()).toMatchObject({
      from: localDayThisMonth(new Date().getDate()).toISOString(),
      to: localDayThisMonth(new Date().getDate() + 1).toISOString(),
    });

    // the sheet has its own header close button besides Shadcn's built-in one
    await user.click(within(sheet).getAllByRole("button", { name: i18n.t("closeButton") })[0]);
    // regression-guard: not in spec — D11 says the button shows the count, not the "(n)" format
    expect(
      await screen.findByRole("button", { name: `${i18n.t("ownerFilterButton")} (1)` })
    ).toBeInTheDocument();
  });

  it("counts a date preset and a status as 2 filters", () => {
    renderDashboard("/owner/dashboard?tab=history&preset=last-7-days&status=no-show");

    // regression-guard: not in spec — "(n)" format (D11 only says the count is shown)
    expect(screen.getByRole("button", { name: `${i18n.t("ownerFilterButton")} (2)` })).toBeInTheDocument();
  });

  it("shows no count while no filter is active", () => {
    renderDashboard();

    expect(screen.getByRole("button", { name: i18n.t("ownerFilterButton") })).toBeInTheDocument();
  });

  it("a custom range picked in the sheet's inline calendar narrows the query", async () => {
    const user = userEvent.setup();
    renderDashboard();

    const sheet = await openSheet(user);
    await user.click(within(sheet).getByRole("button", { name: i18n.t("ownerFilterDateRange") }));
    within(sheet).getByRole("grid");
    await user.click(getDayButton(localDayThisMonth(10)));
    await user.click(getDayButton(localDayThisMonth(12)));
    await user.click(within(sheet).getByRole("button", { name: i18n.t("ownerFilterApply") }));

    // D3: [first day's start, start of the day after the last)
    expect(latestUpcomingArgs()).toMatchObject({
      from: localDayThisMonth(10).toISOString(),
      to: localDayThisMonth(13).toISOString(),
    });
  });
});

describe("OwnerDashboard calendar edge cases", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useOwnerReservationsQuery).mockReturnValue(emptyOwnerReservationsResult);
    vi.mocked(useResolveReservationMutation).mockReturnValue(idleResolveMutation);
  });

  afterEach(async () => {
    await i18n.changeLanguage("en");
  });

  it("a range spanning two months ends at the start of the day after the last day", async () => {
    const user = userEvent.setup();
    renderDashboard();
    const now = new Date();
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 3);

    await user.click(screen.getByRole("button", { name: i18n.t("ownerFilterDateRange") }));
    await user.click(getDayButton(localDayThisMonth(28)));
    await user.click(screen.getByRole("button", { name: /next month/i }));
    await user.click(getDayButton(lastDay));
    await user.click(screen.getByRole("button", { name: i18n.t("ownerFilterApply") }));

    // D3
    expect(latestUpcomingArgs()).toMatchObject({
      from: localDayThisMonth(28).toISOString(),
      to: new Date(now.getFullYear(), now.getMonth() + 1, 4).toISOString(),
    });
  });

  it("in Greek, the calendar uses Greek day names and still starts on Monday", async () => {
    await i18n.changeLanguage("el");
    const user = userEvent.setup();
    renderDashboard();

    await user.click(screen.getByRole("button", { name: i18n.t("ownerFilterDateRange") }));

    // D14: date-fns locale `el` when the UI is Greek; Monday (Δευτέρα) first
    const firstCell = within(await screen.findByRole("grid")).getAllByRole("gridcell")[0];
    expect(within(firstCell).getByRole("button")).toHaveAccessibleName(/^Δευτέρα/);
  });
});

describe("OwnerDashboard tab counts and loading view", () => {
  /** Distinct per-tab results: a single loaded row but a larger server total. */
  function mockTabs(upcoming: Record<string, unknown>, history: Record<string, unknown>): void {
    vi.mocked(useOwnerReservationsQuery).mockImplementation(({ view }) =>
      ({
        ...emptyOwnerReservationsResult,
        ...(view === ReservationView.History ? history : upcoming),
      }) as unknown as ReturnType<typeof useOwnerReservationsQuery>
    );
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useResolveReservationMutation).mockReturnValue(idleResolveMutation);
  });

  it("labels each tab with the server total, not the number of loaded rows", () => {
    mockTabs(
      { data: { items: [createTestReservation()], total: 7 } },
      { data: { items: [createTestReservation()], total: 12 } }
    );
    renderDashboard();

    // DOMAIN.md: tab counts are meta.total — every row in the tab, not just the loaded pages
    expect(screen.getByRole("tab", { name: i18n.t("ownerDashboardTabActive", { count: 7 }) })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: i18n.t("ownerDashboardTabHistory", { count: 12 }) })).toBeInTheDocument();
  });

  it.each([
    ["Upcoming", { isLoading: true, data: undefined }, {}],
    ["History", {}, { isLoading: true, data: undefined }],
  ])("shows the loading view instead of the tabs while %s's first page loads", (_tab, upcoming, history) => {
    mockTabs(upcoming, history);
    renderDashboard();

    // regression-guard: not in spec — page-level loading view while either first page loads
    expect(screen.getByText(i18n.t("ownerDashboardLoading"))).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
  });
});

describe("OwnerDashboard History-tab first-page error", () => {
  const NETWORK_ERROR = { message: "Network request failed" };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useResolveReservationMutation).mockReturnValue(idleResolveMutation);
  });

  it("shows the error inside History, keeps Upcoming's count, and Retry refetches History", async () => {
    const refetch = vi.fn();
    vi.mocked(useOwnerReservationsQuery).mockImplementation(({ view }) =>
      view === ReservationView.History
        ? ({
            ...emptyOwnerReservationsResult,
            data: undefined,
            error: NETWORK_ERROR,
            isLoadingError: true,
            isFetching: false,
            refetch,
          } as unknown as ReturnType<typeof useOwnerReservationsQuery>)
        : emptyOwnerReservationsResult
    );
    const user = userEvent.setup();
    // Radix renders only the active tab's content, so open History through the URL
    renderDashboard("/owner/dashboard?tab=history");

    // oracle: TODO.md issue "owner dashboard error view hides the whole page" — error stays inside the tab
    expect(screen.getByText(i18n.t("reservationsLoadError", { message: NETWORK_ERROR.message }))).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: i18n.t("ownerDashboardTabHistoryNoCount") })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: i18n.t("ownerDashboardTabActive", { count: 0 }) })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: i18n.t("errorRetry") }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});

describe("OwnerDashboard debounced search", () => {
  function latestSearch(tab: "upcoming" | "history"): string | undefined {
    const calls = vi.mocked(useOwnerReservationsQuery).mock.calls;
    return calls[calls.length - (tab === "upcoming" ? 2 : 1)][0].search;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useOwnerReservationsQuery).mockReturnValue(emptyOwnerReservationsResult);
    vi.mocked(useResolveReservationMutation).mockReturnValue(idleResolveMutation);
  });

  it("sends the trimmed term to both tabs only after the typing pause", async () => {
    const user = userEvent.setup();
    renderDashboard();

    await user.type(screen.getByPlaceholderText(i18n.t("ownerDashboardSearchHint")), "  john smi  ");

    // pagination plan 2.7: debounced (300 ms) — nothing sent the moment typing stops
    expect(latestSearch("upcoming")).toBeUndefined();
    // DOMAIN.md: the term is trimmed; search is shared by both tabs (plan D9)
    await waitFor(() => expect(latestSearch("upcoming")).toBe("john smi"));
    expect(latestSearch("history")).toBe("john smi");
  });

  it("a whitespace-only term sends no search", async () => {
    const user = userEvent.setup();
    renderDashboard();
    const input = screen.getByPlaceholderText(i18n.t("ownerDashboardSearchHint"));

    await user.type(input, "john");
    await waitFor(() => expect(latestSearch("upcoming")).toBe("john"));
    await user.clear(input);
    await user.type(input, "   ");

    // DOMAIN.md: empty (after trimming) means no filter
    await waitFor(() => expect(latestSearch("upcoming")).toBeUndefined());
  });
});

describe("OwnerDashboard resolve actions", () => {
  // Inside the 24h resolve window, so the Complete / No-show buttons render.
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

  it.each([
    [i18n.t("ownerMobileComplete"), "completed"],
    [i18n.t("ownerMobileNoShow"), "no-show"],
  ])("%s resolves the reservation as %s", async (buttonLabel, status) => {
    const user = userEvent.setup();
    renderDashboard();

    // desktop and mobile layouts both render in jsdom — take the first button
    await user.click(screen.getAllByRole("button", { name: new RegExp(buttonLabel) })[0]);

    // DOMAIN.md: an owner resolves to completed or no-show (hyphenated on the wire)
    expect(idleResolveMutation.mutateAsync).toHaveBeenCalledWith({ id: resolvableReservation.id, status });
  });

  it("the success toast shows the server's message, or the localized fallback when it has none", async () => {
    const user = userEvent.setup();
    renderDashboard();

    await user.click(screen.getAllByRole("button", { name: new RegExp(i18n.t("ownerMobileComplete")) })[0]);
    const options = vi.mocked(toast.promise).mock.calls[0][1] as unknown as {
      success: (data: { message: string }) => string;
    };

    // regression-guard: not in spec — success text precedence
    expect(options.success({ message: "Reservation successfully updated as completed" })).toBe(
      "Reservation successfully updated as completed"
    );
    expect(options.success({ message: "" })).toBe(i18n.t("ownerResolvedSnackbar"));
  });
});

describe("OwnerDashboard URL write-back", () => {
  /** Renders the current location's query string so the test can read what the page wrote. */
  function LocationProbe() {
    const location = useLocation();
    return <output data-testid="location-search">{location.search}</output>;
  }

  function renderWithProbe(initialEntry = "/owner/dashboard") {
    return render(
      <MemoryRouter initialEntries={[initialEntry]}>
        <OwnerDashboard />
        <LocationProbe />
      </MemoryRouter>
    );
  }

  function currentParams(): URLSearchParams {
    return new URLSearchParams(screen.getByTestId("location-search").textContent ?? "");
  }

  /** `yyyy-MM-dd` of a local day — D10's URL day format. */
  function urlDay(date: Date): string {
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${date.getFullYear()}-${month}-${day}`;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useOwnerReservationsQuery).mockReturnValue(emptyOwnerReservationsResult);
    vi.mocked(useResolveReservationMutation).mockReturnValue(idleResolveMutation);
  });

  it("stores a preset by name, not as dates", async () => {
    const user = userEvent.setup();
    renderWithProbe();

    await user.click(screen.getByRole("button", { name: i18n.t("ownerFilterToday") }));

    // D10: presets by name so "today" recomputes on reload
    await waitFor(() => expect(currentParams().get("preset")).toBe("today"));
    expect(currentParams().get("tab")).toBe("upcoming");
    expect(currentParams().has("from")).toBe(false);
  });

  it("stores a custom range as local days with the last day inclusive", async () => {
    const user = userEvent.setup();
    renderWithProbe();

    await user.click(screen.getByRole("button", { name: i18n.t("ownerFilterDateRange") }));
    await user.click(getDayButton(localDayThisMonth(10)));
    await user.click(getDayButton(localDayThisMonth(12)));
    await user.click(screen.getByRole("button", { name: i18n.t("ownerFilterApply") }));

    // D10: custom ranges as local dates, `to` = last day (inclusive) in the URL
    await waitFor(() => expect(currentParams().get("preset")).toBe("custom"));
    expect(currentParams().get("from")).toBe(urlDay(localDayThisMonth(10)));
    expect(currentParams().get("to")).toBe(urlDay(localDayThisMonth(12)));
  });

  it("holds only the active tab's filter, and each tab keeps its own choice", async () => {
    const user = userEvent.setup();
    renderWithProbe();

    await user.click(screen.getByRole("button", { name: i18n.t("ownerFilterToday") }));
    await user.click(screen.getByRole("tab", { name: /History/ }));

    // D10: only the active tab's state is in the URL
    await waitFor(() => expect(currentParams().get("tab")).toBe("history"));
    expect(currentParams().has("preset")).toBe(false);

    await user.click(screen.getByRole("tab", { name: /Active/ }));

    // D9: switching tabs keeps each tab's own choice
    await waitFor(() => expect(currentParams().get("preset")).toBe("today"));
  });

  it("never writes the search term", async () => {
    const user = userEvent.setup();
    renderWithProbe();

    await user.type(screen.getByPlaceholderText(i18n.t("ownerDashboardSearchHint")), "john");
    await waitFor(() => expect(latestUpcomingArgs().search).toBe("john"));

    // D10: search is not in the URL
    expect(screen.getByTestId("location-search").textContent).not.toContain("john");
  });
});
