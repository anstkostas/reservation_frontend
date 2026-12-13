import type { TFunction } from "i18next";

/**
 * Returns the localized label of a restaurant tag (`tags.<key>` in the locale files).
 *
 * @param {TFunction} t - i18next translate function from `useTranslation()`
 * @param {string} key - Tag key as sent by the API, e.g. `sea_view`
 * @returns {string} The label, or the raw key when the locale files have none.
 */
export function getTagLabel(t: TFunction, key: string): string {
  // Tags live in the database, so the key can't be typed against en.json
  const translate = t as unknown as (k: string, options: { defaultValue: string }) => string;
  return translate(`tags.${key}`, { defaultValue: key });
}
