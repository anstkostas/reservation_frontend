/** Tag categories — mirrors the `TagCategory` enum in the backend's Prisma schema. */
export const TAG_CATEGORIES = {
  CUISINE: "cuisine",
  FEATURE: "feature",
} as const;

export type TagCategory = (typeof TAG_CATEGORIES)[keyof typeof TAG_CATEGORIES];

/** Highest `priceLevel` a restaurant can have (the lowest is 1). */
export const PRICE_LEVEL_MAX = 4;
