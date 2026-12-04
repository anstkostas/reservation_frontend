import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { resolveErrorMessage } from "@/lib/apiError";
import type { ApiError } from "@/types/api";

export interface TabRefreshErrorProps {
  error: ApiError;
  /** Fire-and-forget: refetch() never rejects (throwOnError is off); the query's error state drives the UI. */
  onRetry: () => void;
  isRetrying: boolean;
}

/**
 * Inline note shown above a reservation list when a background refetch failed but the last loaded rows
 * are still on screen. The rows stay visible (they may be slightly out of date); the note says so and
 * offers a Retry. A failure with no rows to show uses the full in-tab error view instead.
 *
 * @param props - The refetch error, the retry callback, and whether a retry is in flight
 * @returns The note element
 */
export function TabRefreshError({ error, onRetry, isRetrying }: TabRefreshErrorProps) {
  const { t } = useTranslation();
  return (
    <div
      role="alert"
      className="mb-4 flex flex-col gap-2 rounded-md border border-destructive/50 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
    >
      <span className="text-destructive">
        {t("reservationsRefreshError", { message: resolveErrorMessage(t, error) })}
      </span>
      <Button variant="outline" size="sm" onClick={onRetry} disabled={isRetrying}>
        {t("errorRetry")}
      </Button>
    </div>
  );
}
