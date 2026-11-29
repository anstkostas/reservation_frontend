/** Values a query param may take. `undefined` means "leave the param out". */
export type QueryParamValue = string | number | undefined;

/**
 * Builds a URL query string from a params object.
 * Skips `undefined` and empty-string values, so optional params (first-page `cursor`, blank `search`)
 * never reach the server as `cursor=` or `search=`. Values are URL-encoded.
 *
 * @param {Record<string, QueryParamValue>} params - Param names mapped to their values.
 * @returns {string} `"?key=value&..."`, or `""` when no param has a value.
 */
export function toQueryString(params: Record<string, QueryParamValue>): string {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "") continue;
    searchParams.append(key, String(value));
  }
  const query = searchParams.toString();
  return query ? `?${query}` : "";
}
