import type { InfiniteData } from "@tanstack/react-query";
import type { PagedList, PaginatedResponse } from "@/types/api";

/**
 * Flattens every loaded page of a cursor-paginated list into one ordered list (`select` for infinite queries).
 * `total` comes from the first page — every page reports the same filtered count (it ignores the cursor), and the
 * first page is the one that always exists. No pages yet → `{ items: [], total: 0 }`.
 *
 * @template T
 * @param {InfiniteData<PaginatedResponse<T>, string | null>} data - The infinite query's pages, oldest first.
 * @returns {PagedList<T>} All loaded items in page order, plus the total count.
 */
export function toPagedList<T>(data: InfiniteData<PaginatedResponse<T>, string | null>): PagedList<T> {
  return {
    items: data.pages.flatMap((page) => page.data),
    total: data.pages[0]?.meta.total ?? 0,
  };
}

/**
 * Next page's cursor for `getNextPageParam`: the last page's opaque `meta.nextCursor` while `hasMore`, else `null`
 * (TanStack v5: `null` ends the list → `hasNextPage` false).
 *
 * @template T
 * @param {PaginatedResponse<T>} lastPage - The most recently loaded page.
 * @returns {string | null} The cursor to request next, or `null` when there is no next page.
 */
export function getNextCursor<T>(lastPage: PaginatedResponse<T>): string | null {
  return lastPage.meta.hasMore ? lastPage.meta.nextCursor : null;
}
