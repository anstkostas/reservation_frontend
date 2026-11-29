import { useRestaurants } from "@/features/restaurants/queries";
import { RestaurantCard } from "@/features/restaurants/components/RestaurantCard";
import { InfiniteScrollControls } from "@/components/InfiniteScrollSentinel";
import { useTranslation } from "react-i18next";
import { resolveErrorMessage } from "@/lib/apiError";
import type { ApiError } from "@/types/api";

export default function RestaurantList() {
  const { t } = useTranslation();
  const { data, isLoading, error, fetchNextPage, hasNextPage, isFetchingNextPage, isFetchNextPageError } =
    useRestaurants();
  const restaurants = data?.items;

  if (isLoading) {
    return <div className="p-8 text-center text-muted-foreground">{t("restaurantListLoading")}</div>;
  }

  // A failed *next* page keeps the loaded cards and shows a retry row under them instead.
  if (error && !isFetchNextPageError) {
    return (
      <div className="p-8 text-center text-red-500">{t("restaurantListError", { message: resolveErrorMessage(t, error as ApiError) })}</div>
    );
  }

  if (!restaurants?.length) {
    return (
      <div className="container mx-auto py-8 px-4 md:px-6 lg:px-8">
        <h1 className="text-3xl font-bold mb-8">{t("restaurantListTitle")}</h1>
        <p className="text-muted-foreground">
          {t("restaurantListEmpty")}
        </p>
      </div>
    );
  }

  return (
    <div className="container mx-auto py-8 px-4 md:px-6 lg:px-8">
      <h1 className="text-3xl font-bold mb-8">{t("restaurantListTitle")}</h1>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-6 lg:gap-12">
        {restaurants.map((restaurant) => (
          <RestaurantCard key={restaurant.id} restaurant={restaurant} />
        ))}
      </div>
      <InfiniteScrollControls
        hasNextPage={hasNextPage}
        isFetchingNextPage={isFetchingNextPage}
        isFetchNextPageError={isFetchNextPageError}
        fetchNextPage={fetchNextPage}
      />
    </div>
  );
}
