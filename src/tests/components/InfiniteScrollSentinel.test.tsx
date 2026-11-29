/**
 * Component tests for components/InfiniteScrollSentinel.tsx (InfiniteScrollSentinel, InfiniteScrollFooter,
 * InfiniteScrollControls).
 * Type: component — prop-driven, rendered with RTL; IntersectionObserver is the controllable fake from setup.ts.
 * Oracle: cursor-pagination-migration-plan.md §Phase 2 step 2.4 (rootMargin 300px; intersect → onVisible; disabled →
 * not called; disconnect on unmount; spinner while fetching the next page; retry button on a next-page error, never
 * an auto-retry) + step 2.9; the components' JSDoc for the re-arm behavior; i18n keys for the footer text.
 * Covers: sentinel — observes its element with rootMargin 300px; one intersection → onVisible exactly once; a
 * non-intersecting entry → not called; disabled → not called; re-armed after disabled toggles off; unmount →
 * observer disconnected. Footer — spinner text while fetching; retry button on error calls onRetry; spinner wins
 * while a retry is in flight; renders nothing when idle. Controls — sentinel fetches the next page once when one
 * exists; never while there is no next page, one is loading, or after a next-page error; retry button →
 * fetchNextPage.
 * Not yet covered: a real page wiring (RestaurantList / ReservationHistory / OwnerDashboard) — e2e territory.
 */
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import i18n from "@/lib/i18n";
import {
  InfiniteScrollControls,
  InfiniteScrollFooter,
  InfiniteScrollSentinel,
} from "@/components/InfiniteScrollSentinel";
import type { IntersectionObserverMock } from "@/tests/setup";

/** Every IntersectionObserver created since the test started (setup.ts resets the list after each test). */
function getObservers(): IntersectionObserverMock[] {
  return (globalThis.IntersectionObserver as unknown as typeof IntersectionObserverMock).instances;
}

/** The most recently created observer — the one currently watching the sentinel. */
function getLatestObserver(): IntersectionObserverMock {
  const latest = getObservers().at(-1);
  if (!latest) throw new Error("No IntersectionObserver was created");
  return latest;
}

describe("InfiniteScrollSentinel", () => {
  it("observes its own element with a 300px root margin", () => {
    const { container } = render(<InfiniteScrollSentinel onVisible={vi.fn()} disabled={false} />);

    const observer = getLatestObserver();
    expect(observer.rootMargin).toBe("300px");
    expect(observer.observedElements).toEqual([container.firstChild]);
  });

  it("calls onVisible exactly once when the sentinel scrolls into view", () => {
    const onVisible = vi.fn();
    render(<InfiniteScrollSentinel onVisible={onVisible} disabled={false} />);

    act(() => {
      getLatestObserver().trigger(true);
      // A second report before the parent reacts (e.g. a scroll jitter) must not request a second page.
      getLatestObserver().trigger(true);
    });

    expect(onVisible).toHaveBeenCalledTimes(1);
  });

  it("does not call onVisible for a non-intersecting entry", () => {
    const onVisible = vi.fn();
    render(<InfiniteScrollSentinel onVisible={onVisible} disabled={false} />);

    act(() => {
      getLatestObserver().trigger(false);
    });

    expect(onVisible).not.toHaveBeenCalled();
  });

  it("does not call onVisible while disabled", () => {
    const onVisible = vi.fn();
    render(<InfiniteScrollSentinel onVisible={onVisible} disabled={true} />);

    act(() => {
      for (const observer of getObservers()) observer.trigger(true);
    });

    expect(onVisible).not.toHaveBeenCalled();
  });

  it("fires again after the parent re-enables it (next fetch finished, sentinel still on screen)", () => {
    const onVisible = vi.fn();
    const { rerender } = render(<InfiniteScrollSentinel onVisible={onVisible} disabled={false} />);
    act(() => {
      getLatestObserver().trigger(true);
    });

    rerender(<InfiniteScrollSentinel onVisible={onVisible} disabled={true} />);
    rerender(<InfiniteScrollSentinel onVisible={onVisible} disabled={false} />);
    act(() => {
      getLatestObserver().trigger(true);
    });

    expect(onVisible).toHaveBeenCalledTimes(2);
  });

  it("disconnects its observer on unmount", () => {
    const { unmount } = render(<InfiniteScrollSentinel onVisible={vi.fn()} disabled={false} />);
    const observer = getLatestObserver();

    unmount();

    expect(observer.isDisconnected).toBe(true);
  });
});

describe("InfiniteScrollFooter", () => {
  it("shows the loading-more indicator while the next page is being fetched", () => {
    render(<InfiniteScrollFooter isFetchingNextPage={true} isFetchNextPageError={false} onRetry={vi.fn()} />);

    expect(screen.getByText(i18n.t("listLoadingMore"))).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: i18n.t("errorRetry") })).not.toBeInTheDocument();
  });

  it("shows the error message and a retry button that calls onRetry when the next page failed", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(<InfiniteScrollFooter isFetchingNextPage={false} isFetchNextPageError={true} onRetry={onRetry} />);

    expect(screen.getByText(i18n.t("listLoadMoreError"))).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: i18n.t("errorRetry") }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("shows the loading indicator, not the retry button, while a retry is in flight", () => {
    // TanStack keeps the error flag set until the retried fetch succeeds, so both flags are true mid-retry.
    render(<InfiniteScrollFooter isFetchingNextPage={true} isFetchNextPageError={true} onRetry={vi.fn()} />);

    expect(screen.getByText(i18n.t("listLoadingMore"))).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: i18n.t("errorRetry") })).not.toBeInTheDocument();
  });

  it("renders nothing when idle", () => {
    const { container } = render(
      <InfiniteScrollFooter isFetchingNextPage={false} isFetchNextPageError={false} onRetry={vi.fn()} />
    );

    expect(container).toBeEmptyDOMElement();
  });
});

describe("InfiniteScrollControls", () => {
  /** Simulates the sentinel scrolling into view on every observer that exists (none exist while disabled). */
  function scrollSentinelIntoView(): void {
    act(() => {
      for (const observer of getObservers()) observer.trigger(true);
    });
  }

  it("fetches the next page exactly once when the sentinel scrolls into view and a next page exists", () => {
    const fetchNextPage = vi.fn();
    render(
      <InfiniteScrollControls
        hasNextPage={true}
        isFetchingNextPage={false}
        isFetchNextPageError={false}
        fetchNextPage={fetchNextPage}
      />
    );

    scrollSentinelIntoView();
    scrollSentinelIntoView();

    expect(fetchNextPage).toHaveBeenCalledTimes(1);
  });

  // Plan step 2.4: disabled = no next page, a fetch in flight, or a next-page error (never auto-retry in a loop).
  it.each([
    ["there is no next page", { hasNextPage: false, isFetchingNextPage: false, isFetchNextPageError: false }],
    ["the next page is already loading", { hasNextPage: true, isFetchingNextPage: true, isFetchNextPageError: false }],
    ["the next page just failed", { hasNextPage: true, isFetchingNextPage: false, isFetchNextPageError: true }],
  ])("does not fetch when the sentinel scrolls into view while %s", (_label, flags) => {
    const fetchNextPage = vi.fn();
    render(<InfiniteScrollControls {...flags} fetchNextPage={fetchNextPage} />);

    scrollSentinelIntoView();

    expect(fetchNextPage).not.toHaveBeenCalled();
  });

  it("retries through fetchNextPage when the footer's retry button is clicked after a failure", async () => {
    const user = userEvent.setup();
    const fetchNextPage = vi.fn();
    render(
      <InfiniteScrollControls
        hasNextPage={true}
        isFetchingNextPage={false}
        isFetchNextPageError={true}
        fetchNextPage={fetchNextPage}
      />
    );

    await user.click(screen.getByRole("button", { name: i18n.t("errorRetry") }));

    expect(fetchNextPage).toHaveBeenCalledTimes(1);
  });
});
