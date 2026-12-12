import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { ReservationView } from "@/constants";
import { InfiniteScrollControls } from "@/components/InfiniteScrollSentinel";
import { useMyBookedRestaurantsQuery, useMyReservationsQuery } from "@/features/reservations/queries";
import { ReservationCard } from "@/features/reservations/components/ReservationCard";
import { ReservationDetailModal } from "@/features/reservations/components/ReservationDetailModal";
import { TabLoadError } from "@/features/reservations/components/TabLoadError";
import { TabRefreshError } from "@/features/reservations/components/TabRefreshError";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CalendarDays, History, UtensilsCrossed } from "lucide-react";
import type { BookedRestaurant, Reservation } from "@/types/api";

/** Radix Select can't hold an empty value, so "All restaurants" uses this sentinel and maps to "no restaurantId". */
const ALL_RESTAURANTS = "all";
/** With a single booked restaurant the filter could only repeat the unfiltered list, so it starts at two (D13). */
const MIN_RESTAURANTS_FOR_FILTER = 2;

/**
 * Customer "My Reservations" Page.
 *
 * Logic:
 * - One infinite query per tab, both started on mount so both tab counts are correct immediately.
 *   The server filters and sorts each tab: Upcoming = active (soonest first), History = everything else
 *   (newest first). Tab counts come from `total`, not from the number of loaded rows.
 * - Each tab loads further pages as its `InfiniteScrollControls` sentinel scrolls into view.
 * - Restaurant filter: a Select above the tabs, shown only when the customer has booked 2+ restaurants.
 *   The choice is local state (not in the URL) and narrows both tabs and their counts.
 * - Interaction: Clicking a card opens `ReservationDetailModal`.
 * - Empty States: Displays specific messaging/actions (e.g., "Book a Table") when lists are empty; with a
 *   restaurant selected, an empty tab shows a short "no reservations at this restaurant" line instead.
 * - Errors: a failure with no cards loaded shows inside the failing tab with a Retry button; the title and
 *   the other tab stay usable. A failed background refetch keeps the loaded cards and shows an inline note
 *   with Retry above them. A failed next page keeps the cards and retries from the footer.
 */
export default function ReservationHistory() {
  const { t } = useTranslation();
  const [restaurantId, setRestaurantId] = useState<string | undefined>(undefined);
  const bookedRestaurantsQuery = useMyBookedRestaurantsQuery();
  const upcomingQuery = useMyReservationsQuery(ReservationView.Upcoming, restaurantId);
  const historyQuery = useMyReservationsQuery(ReservationView.History, restaurantId);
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
  // A failed restaurants request just hides the filter — the lists themselves still work unfiltered.
  const bookedRestaurants = bookedRestaurantsQuery.data ?? [];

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

      {bookedRestaurants.length >= MIN_RESTAURANTS_FOR_FILTER && (
        <RestaurantFilter restaurants={bookedRestaurants} value={restaurantId} onChange={setRestaurantId} />
      )}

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
            restaurantId ? <RestaurantNoMatches /> : <EmptyState />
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
            restaurantId ? (
              <RestaurantNoMatches />
            ) : (
              <div className="text-center py-12 border-2 border-dashed rounded-lg bg-muted/50">
                <p className="text-muted-foreground">{t("reservationHistoryEmptyPastDetail")}</p>
              </div>
            )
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

interface RestaurantFilterProps {
  restaurants: BookedRestaurant[];
  value: string | undefined;
  onChange: (restaurantId: string | undefined) => void;
}

/** "All restaurants" + every booked restaurant; picking "All" clears the filter. */
function RestaurantFilter({ restaurants, value, onChange }: RestaurantFilterProps) {
  const { t } = useTranslation();
  return (
    <div className="mb-6">
      <Select
        value={value ?? ALL_RESTAURANTS}
        onValueChange={(next) => onChange(next === ALL_RESTAURANTS ? undefined : next)}
      >
        <SelectTrigger className="w-full sm:w-64" aria-label={t("reservationHistoryFilterRestaurant")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL_RESTAURANTS}>{t("reservationHistoryFilterAllRestaurants")}</SelectItem>
          {restaurants.map((restaurant) => (
            <SelectItem key={restaurant.id} value={restaurant.id}>
              {restaurant.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function RestaurantNoMatches() {
  const { t } = useTranslation();
  return (
    <div className="text-center py-12 border-2 border-dashed rounded-lg bg-muted/50">
      <p className="text-muted-foreground">{t("reservationHistoryFilterNoMatches")}</p>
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
