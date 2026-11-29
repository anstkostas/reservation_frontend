/**
 * Unit tests for lib/pagedList.ts (toPagedList, getNextCursor).
 * Type: unit — pure functions, no mocks.
 * Oracle: cursor-pagination-migration-plan.md §API contract — `data` is one page of items; `meta.nextCursor` is the
 * opaque cursor for the next page and is `null` when `hasMore` is false; `meta.total` counts every matching row and
 * ignores the cursor — plus the Phase 2 review follow-up spec (total taken from the first page; no pages → 0).
 * Covers: toPagedList — items flattened in page order across several pages; total from the first page, even when a
 * later page reports a different count (a row added mid-scroll); no pages → { items: [], total: 0 }.
 * getNextCursor — hasMore → that page's nextCursor; hasMore false → null.
 * Not yet covered: none.
 */
import type { InfiniteData } from "@tanstack/react-query";
import { getNextCursor, toPagedList } from "@/lib/pagedList";
import type { PageMeta, PaginatedResponse, Reservation } from "@/types/api";
import { createSuccessResponse, createTestReservation } from "@/tests/fixtures/builders";

/** One page of a paginated list: the shared success envelope plus the pagination `meta`. */
function createPageResponse(items: Reservation[], meta: PageMeta): PaginatedResponse<Reservation> {
  return { ...createSuccessResponse(items), meta };
}

/** Wraps pages in TanStack's infinite-query cache shape (one page param per page; the first is null). */
function toInfiniteData(
  pages: PaginatedResponse<Reservation>[],
  pageParams: (string | null)[]
): InfiniteData<PaginatedResponse<Reservation>, string | null> {
  return { pages, pageParams };
}

describe("toPagedList", () => {
  it("flattens every page's items into one list, in page order", () => {
    const first = [createTestReservation({ id: "r1" }), createTestReservation({ id: "r2" })];
    const second = [createTestReservation({ id: "r3" }), createTestReservation({ id: "r4" })];
    const third = [createTestReservation({ id: "r5" })];
    const data = toInfiniteData(
      [
        createPageResponse(first, { nextCursor: "c2", hasMore: true, total: 5 }),
        createPageResponse(second, { nextCursor: "c3", hasMore: true, total: 5 }),
        createPageResponse(third, { nextCursor: null, hasMore: false, total: 5 }),
      ],
      [null, "c2", "c3"]
    );

    const result = toPagedList(data);

    expect(result.items.map((reservation) => reservation.id)).toEqual(["r1", "r2", "r3", "r4", "r5"]);
    expect(result.total).toBe(5);
  });

  it("takes total from the first page, even when a later page reports a different count", () => {
    // A row created between page fetches makes page 2 count one more — the tab label must not jump mid-scroll.
    const data = toInfiniteData(
      [
        createPageResponse([createTestReservation({ id: "r1" })], { nextCursor: "c2", hasMore: true, total: 2 }),
        createPageResponse([createTestReservation({ id: "r2" })], { nextCursor: null, hasMore: false, total: 3 }),
      ],
      [null, "c2"]
    );

    expect(toPagedList(data).total).toBe(2);
  });

  it("returns an empty list with total 0 when no page has loaded", () => {
    expect(toPagedList(toInfiniteData([], []))).toEqual({ items: [], total: 0 });
  });
});

describe("getNextCursor", () => {
  it("returns the page's nextCursor when the server says there is more", () => {
    const page = createPageResponse([createTestReservation()], { nextCursor: "eyJpZCI6InIxIn0", hasMore: true, total: 9 });

    expect(getNextCursor(page)).toBe("eyJpZCI6InIxIn0");
  });

  it("returns null when the server says there is no more", () => {
    const page = createPageResponse([createTestReservation()], { nextCursor: null, hasMore: false, total: 1 });

    expect(getNextCursor(page)).toBeNull();
  });
});
