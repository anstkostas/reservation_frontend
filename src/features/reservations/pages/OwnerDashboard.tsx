import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Search, CalendarDays, History, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import type { UseInfiniteQueryResult } from "@tanstack/react-query";
import { OWNER_TAB, SEARCH_MAX_LENGTH, type OwnerTab } from "@/constants";
import { InfiniteScrollControls } from "@/components/InfiniteScrollSentinel";
import { useDebouncedValue } from "@/lib/useDebouncedValue";
import {
  useOwnerReservationsQuery,
  useOwnerToResolveCountQuery,
  useResolveReservationMutation,
} from "@/features/reservations/queries";
import { countActiveFilters, useOwnerFilters } from "@/features/reservations/useOwnerFilters";
import { OwnerFilterBar } from "@/features/reservations/components/OwnerFilterBar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { OwnerTableViewMobile } from "@/features/reservations/components/OwnerTableViewMobile";
import { OwnerTableViewTabletDesktop } from "@/features/reservations/components/OwnerTableViewTabletDesktop";
import { TabLoadError } from "@/features/reservations/components/TabLoadError";
import { isApiError, resolveErrorMessage } from "@/lib/apiError";
import { TabRefreshError } from "@/features/reservations/components/TabRefreshError";
import { getResolveWindow } from "@/features/reservations/resolveWindow";
import type { ApiError, PagedList, Reservation, ReservationStatus } from "@/types/api";

/** Owner search waits this long after the last keystroke before querying the server. */
const SEARCH_DEBOUNCE_MS = 300;

/**
 * Main Dashboard for Restaurant Owners.
 *
 * Logic:
 * - Data Fetching: one infinite query per tab — 'Active' (status active, soonest first) and 'History'
 *   (completed/no-show/canceled, newest first). The server filters, sorts and searches; the page does neither.
 * - Search: the trimmed input is debounced, then sent as `search` to both tabs (every word must match the
 *   customer's first name, last name or email). Previous rows stay visible while a new search loads.
 * - Tab counts come from each query's `total`, not from the number of loaded rows.
 * - Filters (useOwnerFilters): each tab keeps its own date range / quick pick (History also a status); the active
 *   tab's choice lives in the URL. Upcoming's "Needs resolving" switches it to the server's to-resolve view.
 *   A badge on the Upcoming tab shows how many reservations need resolving (loaded once per page load).
 * - Empty: with a filter or search active, 0 rows shows "no matches" + Clear instead of the empty tables.
 * - Actions: Allows marking reservations as 'completed' or 'no-show' — only inside the 24h resolve window
 *   after scheduledAt (getResolveWindow); older active rows show "Auto-completing" until the server job runs.
 * - Errors: a failure with no rows loaded shows inside the failing tab with a Retry button; header, search
 *   and the other tab stay usable. A failed background refetch keeps the loaded rows and shows an inline
 *   note with Retry above them. A failed next page keeps the rows and retries from the footer.
 */
export default function OwnerDashboard() {
  const { t } = useTranslation();
  const [searchTerm, setSearchTerm] = useState("");
  const debouncedSearch = useDebouncedValue(searchTerm.trim(), SEARCH_DEBOUNCE_MS);
  // Blank search → undefined, so the param is left out of the request.
  const search = debouncedSearch || undefined;
  const { activeTab, setActiveTab, filters, setTabFilter, queryParams } = useOwnerFilters();
  const activeQuery = useOwnerReservationsQuery({ ...queryParams[OWNER_TAB.UPCOMING], search });
  const historyQuery = useOwnerReservationsQuery({ ...queryParams[OWNER_TAB.HISTORY], search });
  const toResolveCount = useOwnerToResolveCountQuery().data ?? 0;
  const resolveMutation = useResolveReservationMutation();

  const handleResolve = (id: string, status: ReservationStatus) => {
    toast.promise(resolveMutation.mutateAsync({ id, status }), {
      loading: t("ownerResolveLoading"),
      success: (data) => data.message || t("ownerResolvedSnackbar"),
      // per-code translation (e.g. outside the resolve window), English server message as fallback
      error: (err) => (isApiError(err) && resolveErrorMessage(t, err)) || t("ownerResolveError"),
    });
  };

  function renderTable(
    query: UseInfiniteQueryResult<PagedList<Reservation>, ApiError>,
    tab: OwnerTab,
    showActions: boolean
  ) {
    // Replace the table only when there are no rows to show. A refetch that fails while rows exist
    // (isRefetchError) keeps them with a note; a failed *next* page keeps them with a footer retry.
    if (query.isLoadingError) {
      return (
        <TabLoadError error={query.error} onRetry={() => void query.refetch()} isRetrying={query.isFetching} />
      );
    }

    const isNarrowed = countActiveFilters(filters[tab]) > 0 || Boolean(search);
    if (query.data && query.data.items.length === 0 && isNarrowed) {
      return (
        <div className="flex flex-col items-center gap-3 py-10 text-center text-muted-foreground">
          <p>{t("ownerFilterNoMatches")}</p>
          {/* clears the search too: with only a search active, clearing the tab filter alone would change nothing */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setTabFilter(tab, {});
              setSearchTerm("");
            }}
          >
            {t("ownerFilterClear")}
          </Button>
        </div>
      );
    }

    const tableReservations = query.data?.items ?? [];
    return (
      <>
        {query.isRefetchError && (
          <TabRefreshError
            error={query.error}
            onRetry={() => void query.refetch()}
            isRetrying={query.isFetching}
          />
        )}

        <div className="hidden md:block rounded-md border">
          <OwnerTableViewTabletDesktop
            reservations={tableReservations}
            getResolveWindow={getResolveWindow}
            handleResolve={handleResolve}
            resolveMutation={resolveMutation}
            showActions={showActions}
          />
        </div>

        <div className="md:hidden space-y-4">
          <OwnerTableViewMobile
            reservations={tableReservations}
            getResolveWindow={getResolveWindow}
            handleResolve={handleResolve}
            resolveMutation={resolveMutation}
            showActions={showActions}
          />
        </div>

        <InfiniteScrollControls
          hasNextPage={query.hasNextPage}
          isFetchingNextPage={query.isFetchingNextPage}
          isFetchNextPageError={query.isFetchNextPageError}
          fetchNextPage={query.fetchNextPage}
        />
      </>
    );
  }

  if (activeQuery.isLoading || historyQuery.isLoading) {
    return (
      <div className="container mx-auto p-6 flex justify-center items-center h-[50vh]">
        <div className="animate-pulse text-muted-foreground">{t("ownerDashboardLoading")}</div>
      </div>
    );
  }

  return (
    <div className="container mx-auto p-6 space-y-8 animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{t("ownerDashboardTitle")}</h1>
          <p className="text-muted-foreground mt-1">{t("ownerDashboardSubtitle")}</p>
        </div>
        <div className="relative w-full md:w-72">
          <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder={t("ownerDashboardSearchHint")}
            className="pl-8"
            value={searchTerm}
            maxLength={SEARCH_MAX_LENGTH}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(value) => setActiveTab(value === OWNER_TAB.HISTORY ? OWNER_TAB.HISTORY : OWNER_TAB.UPCOMING)}
        className="w-full"
      >
        <TabsList className="grid w-full max-w-100 grid-cols-2 mb-8">
          <TabsTrigger value={OWNER_TAB.UPCOMING} className="cursor-pointer">
            <CalendarDays className="mr-2 h-4 w-4" />
            {/* No data yet (loading or failed) → no count: "(0)" would claim there are none. */}
            {activeQuery.data
              ? t("ownerDashboardTabActive", { count: activeQuery.data.total })
              : t("ownerDashboardTabActiveNoCount")}
            {/* display only — a button inside the tab trigger would be invalid nesting; the quick pick applies it */}
            {toResolveCount > 0 && (
              <Badge variant="destructive" className="ml-2 gap-1 px-1.5 py-0">
                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                {t("ownerFilterToResolveBadge", { count: toResolveCount })}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value={OWNER_TAB.HISTORY} className="cursor-pointer">
            <History className="mr-2 h-4 w-4" />
            {historyQuery.data
              ? t("ownerDashboardTabHistory", { count: historyQuery.data.total })
              : t("ownerDashboardTabHistoryNoCount")}
          </TabsTrigger>
        </TabsList>

        <TabsContent value={OWNER_TAB.UPCOMING}>
          <OwnerFilterBar
            tab={OWNER_TAB.UPCOMING}
            filter={filters[OWNER_TAB.UPCOMING]}
            onChange={(filter) => setTabFilter(OWNER_TAB.UPCOMING, filter)}
            toResolveCount={toResolveCount}
          />
          <Card>
            <CardHeader>
              <CardTitle>{t("ownerDashboardCardActiveTitle")}</CardTitle>
              <CardDescription>{t("ownerDashboardCardActiveSubtitle")}</CardDescription>
            </CardHeader>
            <CardContent>{renderTable(activeQuery, OWNER_TAB.UPCOMING, true)}</CardContent>
          </Card>
        </TabsContent>

        <TabsContent value={OWNER_TAB.HISTORY}>
          <OwnerFilterBar
            tab={OWNER_TAB.HISTORY}
            filter={filters[OWNER_TAB.HISTORY]}
            onChange={(filter) => setTabFilter(OWNER_TAB.HISTORY, filter)}
            toResolveCount={toResolveCount}
          />
          <Card>
            <CardHeader>
              <CardTitle>{t("ownerDashboardCardHistoryTitle")}</CardTitle>
              <CardDescription>{t("ownerDashboardCardHistorySubtitle")}</CardDescription>
            </CardHeader>
            <CardContent>{renderTable(historyQuery, OWNER_TAB.HISTORY, false)}</CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
