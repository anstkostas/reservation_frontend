import { useState } from "react";
import { Role, TAG_CATEGORIES } from "@/constants";
import { useParams, useNavigate } from "react-router-dom";
import { useRestaurant } from "@/features/restaurants/queries";
import { getTagLabel } from "@/features/restaurants/tagLabels";
import { RestaurantCuisinePrice } from "@/features/restaurants/components/RestaurantCuisinePrice";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/features/auth/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ReservationCreateModal } from "@/features/reservations/components/ReservationCreateModal";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import { resolveErrorMessage } from "@/lib/apiError";
import { Globe, MapPin, Phone } from "lucide-react";

/**
 * Restaurant detail page with a booking call-to-action.
 *
 * Logic:
 * - Fetches a single restaurant by `id` URL param.
 * - Hides the booking panel for owners — they cannot book their own (or any) restaurant.
 * - Unauthenticated users are redirected to `/login` with the current path preserved for post-login redirect.
 */
export default function RestaurantDetails() {
  const { t } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const { data: restaurant, isLoading, error } = useRestaurant(id);
  const [isBookingOpen, setIsBookingOpen] = useState(false);

  const handleBookClick = () => {
    if (!currentUser) {
      navigate("/login", { state: { from: `/restaurants/${id}` } });
      return;
    }
    if (currentUser.role === Role.CUSTOMER) {
      setIsBookingOpen(true);
    } else {
      toast.error(t("restaurantDetailOwnerBookingError"));
    }
  };

  if (isLoading)
    return (
      <div className="container mx-auto p-4 flex justify-center items-center h-[50vh]">
        <div className="animate-pulse text-muted-foreground">{t("restaurantDetailLoading")}</div>
      </div>
    );

  if (error || !restaurant)
    return (
      <div className="container mx-auto p-4 flex justify-center items-center h-[50vh]">
        <div className="text-destructive">
          {t("restaurantDetailError", {
            message: error ? resolveErrorMessage(t, error) : t("genericError"),
          })}
        </div>
      </div>
    );

  const featureTags = restaurant.tags.filter((tag) => tag.category === TAG_CATEGORIES.FEATURE);

  return (
    <div className="container mx-auto p-4 space-y-8 animate-in fade-in duration-500">
      <div className="relative h-100 w-full rounded-xl overflow-hidden shadow-xl group">
        <img
          src={restaurant.coverImageUrl}
          alt={restaurant.name}
          className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-linear-to-t from-black/80 via-black/40 to-transparent flex items-end p-8">
          <div className="text-white space-y-2">
            <h1 className="text-4xl md:text-5xl font-bold tracking-tight">{restaurant.name}</h1>
            <RestaurantCuisinePrice restaurant={restaurant} className="text-lg text-gray-200" />
            <p className="text-xl md:text-2xl text-gray-200 max-w-2xl font-light">
              {restaurant.description}
            </p>
          </div>
        </div>
      </div>

      {featureTags.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {featureTags.map((tag) => (
            <Badge key={tag.key} variant="secondary" className="rounded-full">
              {getTagLabel(t, tag.key)}
            </Badge>
          ))}
        </div>
      )}

      <div className="grid md:grid-cols-3 gap-8">
        <div className="md:col-span-2 space-y-6">
          <Card>
            <CardContent className="p-6">
              <h2 className="text-2xl font-semibold mb-4">{t("restaurantDetailAbout")}</h2>
              <p className="text-muted-foreground leading-relaxed">
                {restaurant.description} experience awaits you. Enjoy our carefully curated menu in
                a comfortable atmosphere.
              </p>
              <div className="mt-6 space-y-3">
                <div className="flex items-center gap-6 text-sm text-muted-foreground">
                  <div className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 shrink-0" aria-label={t("restaurantDetailAddress")} />
                    <span>{restaurant.address}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Phone className="w-4 h-4 shrink-0" aria-label={t("restaurantDetailPhone")} />
                    <span>{restaurant.phone}</span>
                  </div>
                </div>
                {restaurant.website && (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Globe className="w-4 h-4 shrink-0" aria-label={t("restaurantDetailWebsite")} />
                    <a
                      href={restaurant.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="break-all underline underline-offset-4 hover:text-foreground"
                    >
                      {restaurant.website.replace(/^https?:\/\//, "")}
                    </a>
                  </div>
                )}
                <div className="flex items-center gap-4 text-sm text-muted-foreground">
                  <div className="bg-secondary px-3 py-1 rounded-full flex items-center gap-2">
                    {t("restaurantDetailCapacityChip", { capacity: restaurant.capacity })}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
        {currentUser?.role !== Role.OWNER && (
          <div className="space-y-6">
            <Card className="border-primary/20 shadow-md">
              <CardContent className="p-6 space-y-6">
                <div>
                  <h3 className="text-xl font-semibold">{t("restaurantDetailMakeReservationTitle")}</h3>
                  <p className="text-sm text-muted-foreground mt-1">
                    {t("restaurantDetailMakeReservationSubtitle")}
                  </p>
                </div>
                <Button
                  className="w-full text-lg py-6 cursor-pointer shadow-lg shadow-primary/20"
                  size="lg"
                  onClick={handleBookClick}
                >
                  {t("restaurantDetailBookButton")}
                </Button>
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      <ReservationCreateModal
        restaurantId={restaurant.id}
        restaurantName={restaurant.name}
        open={isBookingOpen}
        onOpenChange={setIsBookingOpen}
      />
    </div>
  );
}
