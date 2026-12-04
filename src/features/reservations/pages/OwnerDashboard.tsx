import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Search, CalendarDays, History } from "lucide-react";
import { toast } from "sonner";
import type { UseInfiniteQueryResult } from "@tanstack/react-query";
import { ReservationView, SEARCH_MAX_LENGTH } from "@/constants";
import { InfiniteScrollControls } from "@/components/InfiniteScrollSentinel";
import { useDebouncedValue } from "@/lib/useDebouncedValue";
import { useOwnerReservationsQuery, useResolveReservationMutation } from "@/features/reservations/queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { OwnerTableViewMobile } from "@/features/reservations/components/OwnerTableViewMobile";
import { OwnerTableViewTabletDesktop } from "@/features/reservations/components/OwnerTableViewTabletDesktop";
import { TabRefreshError } from "@/features/reservations/components/TabRefreshError";
import type { ApiError, PagedList, Reservation, ReservationStatus } from "@/types/api";
import { resolveErrorMessage } from "@/lib/apiError";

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
 * - Actions: Allows marking reservations as 'completed' or 'no-show'.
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
  const activeQuery = useOwnerReservationsQuery({ view: ReservationView.Upcoming, search });
  const historyQuery = useOwnerReservationsQuery({ view: ReservationView.History, search });
  const resolveMutation = useResolveReservationMutation();

  const handleResolve = (id: string, status: ReservationStatus) => {
    toast.promise(resolveMutation.mutateAsync({ id, status }), {
      loading: t("ownerResolveLoading"),
      success: (data) => data.message || t("ownerResolvedSnackbar"),
      error: (err) => (err as ApiError)?.message || t("ownerResolveError"),
    });
  };

  function canUpdate(scheduledAt: string): boolean {
    return new Date(scheduledAt) <= new Date();
  }

  function renderTable(query: UseInfiniteQueryResult<PagedList<Reservation>, ApiError>, showActions: boolean) {
    // Replace the table only when there are no rows to show. A refetch that fails while rows exist
    // (isRefetchError) keeps them with a note; a failed *next* page keeps them with a footer retry.
    if (query.isLoadingError) {
      return (
        <div className="flex flex-col items-center justify-center gap-3 py-8 text-center">
          <span className="text-destructive">
            {t("reservationsLoadError", { message: resolveErrorMessage(t, query.error) })}
          </span>
          {/* refetch() never rejects (throwOnError is off); the query's error state drives the UI. */}
          <Button variant="outline" size="sm" onClick={() => void query.refetch()} disabled={query.isFetching}>
            {t("errorRetry")}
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
            canUpdate={canUpdate}
            handleResolve={handleResolve}
            resolveMutation={resolveMutation}
            showActions={showActions}
          />
        </div>

        <div className="md:hidden space-y-4">
          <OwnerTableViewMobile
            reservations={tableReservations}
            canUpdate={canUpdate}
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

      <Tabs defaultValue="active" className="w-full">
        <TabsList className="grid w-full max-w-100 grid-cols-2 mb-8">
          <TabsTrigger value="active" className="cursor-pointer">
            <CalendarDays className="mr-2 h-4 w-4" />
            {/* No data yet (loading or failed) → no count: "(0)" would claim there are none. */}
            {activeQuery.data
              ? t("ownerDashboardTabActive", { count: activeQuery.data.total })
              : t("ownerDashboardTabActiveNoCount")}
          </TabsTrigger>
          <TabsTrigger value="history" className="cursor-pointer">
            <History className="mr-2 h-4 w-4" />
            {historyQuery.data
              ? t("ownerDashboardTabHistory", { count: historyQuery.data.total })
              : t("ownerDashboardTabHistoryNoCount")}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="active">
          <Card>
            <CardHeader>
              <CardTitle>{t("ownerDashboardCardActiveTitle")}</CardTitle>
              <CardDescription>{t("ownerDashboardCardActiveSubtitle")}</CardDescription>
            </CardHeader>
            <CardContent>{renderTable(activeQuery, true)}</CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="history">
          <Card>
            <CardHeader>
              <CardTitle>{t("ownerDashboardCardHistoryTitle")}</CardTitle>
              <CardDescription>{t("ownerDashboardCardHistorySubtitle")}</CardDescription>
            </CardHeader>
            <CardContent>{renderTable(historyQuery, false)}</CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
