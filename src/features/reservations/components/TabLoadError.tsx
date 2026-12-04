import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { resolveErrorMessage } from "@/lib/apiError";
import type { ApiError } from "@/types/api";

export interface TabLoadErrorProps {
  error: ApiError;
  /** Fire-and-forget: refetch() never rejects (throwOnError is off); the query's error state drives the UI. */
  onRetry: () => void;
  isRetrying: boolean;
}

/**
 * In-tab error view for a reservation list whose load failed with no rows to show.
 * Replaces only that tab's content, so the page header and the other tab stay usable.
 * A failure while rows are loaded uses `TabRefreshError` instead.
 *
 * @param props - The load error, the retry callback, and whether a retry is in flight
 * @returns The error message with a Retry button
 */
export function TabLoadError({ error, onRetry, isRetrying }: TabLoadErrorProps) {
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
