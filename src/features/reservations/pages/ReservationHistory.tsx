import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { ReservationView } from "@/constants";
import { InfiniteScrollControls } from "@/components/InfiniteScrollSentinel";
import { useMyReservationsQuery } from "@/features/reservations/queries";
import { ReservationCard } from "@/features/reservations/components/ReservationCard";
import { ReservationDetailModal } from "@/features/reservations/components/ReservationDetailModal";
import { TabRefreshError } from "@/features/reservations/components/TabRefreshError";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { CalendarDays, History, UtensilsCrossed } from "lucide-react";
import type { ApiError, Reservation } from "@/types/api";
import { resolveErrorMessage } from "@/lib/apiError";

/**
 * Customer "My Reservations" Page.
 *
 * Logic:
 * - One infinite query per tab, both started on mount so both tab counts are correct immediately.
 *   The server filters and sorts each tab: Upcoming = active (soonest first), History = everything else
 *   (newest first). Tab counts come from `total`, not from the number of loaded rows.
 * - Each tab loads further pages as its `InfiniteScrollControls` sentinel scrolls into view.
 * - Interaction: Clicking a card opens `ReservationDetailModal`.
 * - Empty States: Displays specific messaging/actions (e.g., "Book a Table") when lists are empty.
 * - Errors: a failure with no cards loaded shows inside the failing tab with a Retry button; the title and
 *   the other tab stay usable. A failed background refetch keeps the loaded cards and shows an inline note
 *   with Retry above them. A failed next page keeps the cards and retries from the footer.
 */
export default function ReservationHistory() {
  const { t } = useTranslation();
  const upcomingQuery = useMyReservationsQuery(ReservationView.Upcoming);
  const historyQuery = useMyReservationsQuery(ReservationView.History);
  const [selectedReservation, setSelectedReservation] = useState<Reservation | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const handleCardClick = (reservation: Reservation) => {
    setSelectedReservation(reservation);
    setIsModalOpen(true);
  };

  if (upcomingQuery.isLoading || historyQuery.isLoading) {
    return (
      <div className="p-8 text-center text-muted-foreground">{t("reservationHistoryLoading")}</div>
    );
  }

  // A tab's cards are replaced only when none are loaded (isLoadingError). A refetch that fails while cards
  // exist (isRefetchError) keeps them with a note; a failed *next* page keeps them with a footer retry.
  const upcoming = upcomingQuery.data?.items ?? [];
  const history = historyQuery.data?.items ?? [];

  return (
    <div className="container mx-auto py-8 px-4 md:px-6 lg:px-8">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
        <div>
          <h1 className="text-3xl font-bold">{t("reservationHistoryTitle")}</h1>
          <p className="text-muted-foreground">{t("reservationHistorySubtitle")}</p>
        </div>
        <Button asChild>
          <Link to="/restaurants">
            <UtensilsCrossed className="mr-2 h-4 w-4" />
            {t("reservationHistoryBookButton")}
          </Link>
        </Button>
      </div>

      <Tabs defaultValue="upcoming" className="w-full">
        <TabsList className="grid w-full max-w-100 grid-cols-2 mb-8">
          <TabsTrigger value="upcoming" className="cursor-pointer">
            <CalendarDays className="mr-2 h-4 w-4" />
            {/* No data (first load failed) → no count: "(0)" would claim there are none. */}
            {upcomingQuery.data
              ? t("reservationHistoryTabUpcoming", { count: upcomingQuery.data.total })
              : t("reservationHistoryTabUpcomingNoCount")}
          </TabsTrigger>
          <TabsTrigger value="history" className="cursor-pointer">
            <History className="mr-2 h-4 w-4" />
            {historyQuery.data
              ? t("reservationHistoryTabHistory", { count: historyQuery.data.total })
              : t("reservationHistoryTabHistoryNoCount")}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="upcoming">
          {upcomingQuery.isRefetchError && (
            <TabRefreshError
              error={upcomingQuery.error}
              onRetry={() => void upcomingQuery.refetch()}
              isRetrying={upcomingQuery.isFetching}
            />
          )}
          {upcomingQuery.isLoadingError ? (
            <TabLoadError
              error={upcomingQuery.error}
              onRetry={() => void upcomingQuery.refetch()}
              isRetrying={upcomingQuery.isFetching}
            />
          ) : upcoming.length === 0 ? (
            <EmptyState />
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {upcoming.map((r) => (
                  <ReservationCard key={r.id} reservation={r} onClick={handleCardClick} />
                ))}
              </div>
              <InfiniteScrollControls
                hasNextPage={upcomingQuery.hasNextPage}
                isFetchingNextPage={upcomingQuery.isFetchingNextPage}
                isFetchNextPageError={upcomingQuery.isFetchNextPageError}
                fetchNextPage={upcomingQuery.fetchNextPage}
              />
            </>
          )}
        </TabsContent>

        <TabsContent value="history">
          {historyQuery.isRefetchError && (
            <TabRefreshError
              error={historyQuery.error}
              onRetry={() => void historyQuery.refetch()}
              isRetrying={historyQuery.isFetching}
            />
          )}
          {historyQuery.isLoadingError ? (
            <TabLoadError
              error={historyQuery.error}
              onRetry={() => void historyQuery.refetch()}
              isRetrying={historyQuery.isFetching}
            />
          ) : history.length === 0 ? (
            <div className="text-center py-12 border-2 border-dashed rounded-lg bg-muted/50">
              <p className="text-muted-foreground">{t("reservationHistoryEmptyPastDetail")}</p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {history.map((r) => (
                  <ReservationCard key={r.id} reservation={r} onClick={handleCardClick} />
                ))}
              </div>
              <InfiniteScrollControls
                hasNextPage={historyQuery.hasNextPage}
                isFetchingNextPage={historyQuery.isFetchingNextPage}
                isFetchNextPageError={historyQuery.isFetchNextPageError}
                fetchNextPage={historyQuery.fetchNextPage}
              />
            </>
          )}
        </TabsContent>
      </Tabs>

      <ReservationDetailModal
        reservation={
          // Look in both tabs: a canceled reservation moves from Upcoming to History after the refetch.
          selectedReservation
            ? ([...upcoming, ...history].find((r) => r.id === selectedReservation.id) ?? selectedReservation)
            : null
        }
        open={isModalOpen}
        onOpenChange={setIsModalOpen}
      />
    </div>
  );
}

interface TabLoadErrorProps {
  error: ApiError;
  /** Fire-and-forget: refetch() never rejects (throwOnError is off); the query's error state drives the UI. */
  onRetry: () => void;
  isRetrying: boolean;
}

function TabLoadError({ error, onRetry, isRetrying }: TabLoadErrorProps) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
      <span className="text-destructive">{t("reservationsLoadError", { message: resolveErrorMessage(t, error) })}</span>
      <Button variant="outline" size="sm" onClick={onRetry} disabled={isRetrying}>
        {t("errorRetry")}
      </Button>
    </div>
  );
}

function EmptyState() {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center border-2 border-dashed rounded-lg bg-muted/50">
      <div className="bg-background p-4 rounded-full mb-4 shadow-sm">
        <UtensilsCrossed className="h-8 w-8 text-muted-foreground" />
      </div>
      <h3 className="text-lg font-semibold mb-2">{t("reservationHistoryEmptyUpcomingTitle")}</h3>
      <p className="text-muted-foreground max-w-sm mb-6">
        {t("reservationHistoryEmptyUpcomingDetail")}
      </p>
    </div>
  );
}
