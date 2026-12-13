import type { JSX } from "react";
import { useTranslation } from "react-i18next";
import { PRICE_LEVEL_MAX, TAG_CATEGORIES } from "@/constants";
import { getTagLabel } from "@/features/restaurants/tagLabels";
import { cn } from "@/lib/utils";
import type { Restaurant } from "@/types/api";

interface Props {
  restaurant: Restaurant;
  className?: string;
}

/**
 * One line of the form "Greek · Seafood · €€". Either half is left out when the restaurant has no
 * data for it, and nothing is rendered when it has neither.
 *
 * @param {Props} props - The restaurant, plus classes for the line.
 * @returns {JSX.Element | null} The line, or null when there is neither cuisine nor price.
 */
export function RestaurantCuisinePrice({ restaurant, className }: Props): JSX.Element | null {
  const { t } = useTranslation();
  const cuisine = restaurant.tags
    .filter((tag) => tag.category === TAG_CATEGORIES.CUISINE)
    .map((tag) => getTagLabel(t, tag.key))
    .join(" · ");
  const { priceLevel } = restaurant;

  if (!cuisine && priceLevel === null) return null;

  return (
    <p className={cn("flex flex-wrap items-center gap-x-2", className)}>
      {cuisine && <span>{cuisine}</span>}
      {cuisine && priceLevel !== null && <span aria-hidden="true">·</span>}
      {priceLevel !== null && (
        <span
          role="img"
          aria-label={t("restaurantPriceLevelLabel", { level: priceLevel, max: PRICE_LEVEL_MAX })}
        >
          {"€".repeat(priceLevel)}
        </span>
      )}
    </p>
  );
}
