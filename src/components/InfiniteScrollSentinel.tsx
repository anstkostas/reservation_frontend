import { useEffect, useRef, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface InfiniteScrollSentinelProps {
  onVisible: () => void;
  disabled: boolean;
}

interface InfiniteScrollFooterProps {
  isFetchingNextPage: boolean;
  isFetchNextPageError: boolean;
  onRetry: () => void;
}

interface InfiniteScrollControlsProps {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  isFetchNextPageError: boolean;
  fetchNextPage: () => unknown;
}

/**
 * Invisible marker placed after a list. When it scrolls within 300px of the viewport, it calls `onVisible`
 * (pages pass `fetchNextPage`).
 *
 * Logic:
 * - While `disabled` (no next page, a fetch in flight, or a next-page error) no observer exists at all.
 * - Fires at most once per observer: the callback disconnects right after calling `onVisible`. The parent
 *   re-arms it by toggling `disabled` (fetch starts → true, fetch ends → false), which creates a fresh observer.
 *   A fresh observer reports the current intersection immediately, so a short page that leaves the sentinel
 *   on screen keeps loading until the viewport is filled — without ever calling `onVisible` twice for one fetch.
 * - Disconnects on unmount.
 *
 * @param {InfiniteScrollSentinelProps} props - `onVisible` callback and `disabled` flag.
 * @returns {ReactElement} An empty, aria-hidden div.
 */
export function InfiniteScrollSentinel({ onVisible, disabled }: InfiniteScrollSentinelProps): ReactElement {
  const sentinelRef = useRef<HTMLDivElement>(null);
  // Pages pass an inline arrow, so `onVisible` changes every render. Reading it through a ref keeps the
  // observer from being torn down and recreated (and re-firing) on every parent render.
  const onVisibleRef = useRef(onVisible);

  useEffect(() => {
    onVisibleRef.current = onVisible;
  }, [onVisible]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (disabled || !sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        onVisibleRef.current();
      },
      { rootMargin: "300px" }
    );
    observer.observe(sentinel);

    return () => observer.disconnect();
  }, [disabled]);

  return <div ref={sentinelRef} aria-hidden="true" />;
}

/**
 * Status row shown under an infinite list: a spinner while the next page loads, or a retry button when
 * loading the next page failed. Renders nothing otherwise.
 * Retrying is always a user action — the sentinel stays disabled on error, so a failing page never
 * auto-retries in a loop.
 *
 * @param {InfiniteScrollFooterProps} props - Next-page fetch state and the retry callback.
 * @returns {ReactElement | null} The status row, or null when idle.
 */
export function InfiniteScrollFooter({
  isFetchingNextPage,
  isFetchNextPageError,
  onRetry,
}: InfiniteScrollFooterProps): ReactElement | null {
  const { t } = useTranslation();

  // Checked first: during a retry TanStack keeps the error flag set until the new fetch succeeds.
  if (isFetchingNextPage) {
    return (
      <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground" role="status">
        <Loader2 className="h-4 w-4 animate-spin" />
        {t("listLoadingMore")}
      </div>
    );
  }

  if (isFetchNextPageError) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
        <span>{t("listLoadMoreError")}</span>
        <Button variant="outline" size="sm" onClick={onRetry}>
          {t("errorRetry")}
        </Button>
      </div>
    );
  }

  return null;
}

/**
 * Everything an infinite list renders after its last item: the scroll sentinel plus the loading/retry row.
 * Pages spread their infinite query's paging fields into it.
 *
 * Logic:
 * - The sentinel is disabled when there is no next page, while one is loading, or after a next-page error —
 *   the error term is what stops a failing page from retrying in a loop; the footer's button is the only retry.
 * - `fetchNextPage` is not awaited on purpose: TanStack's `fetchNextPage` never rejects — a failure lands in
 *   `isFetchNextPageError`, which the footer renders.
 *
 * @param {InfiniteScrollControlsProps} props - The infinite query's paging flags and its `fetchNextPage`.
 * @returns {ReactElement} Sentinel + footer.
 */
export function InfiniteScrollControls({
  hasNextPage,
  isFetchingNextPage,
  isFetchNextPageError,
  fetchNextPage,
}: InfiniteScrollControlsProps): ReactElement {
  return (
    <>
      <InfiniteScrollSentinel
        onVisible={() => fetchNextPage()}
        disabled={!hasNextPage || isFetchingNextPage || isFetchNextPageError}
      />
      <InfiniteScrollFooter
        isFetchingNextPage={isFetchingNextPage}
        isFetchNextPageError={isFetchNextPageError}
        onRetry={() => fetchNextPage()}
      />
    </>
  );
}
