import { useTranslation } from "react-i18next";
import { format } from "date-fns";
import { Card, CardContent } from "@/components/ui/card";
import { Calendar, Clock, Users, CheckCircle2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReservationStatusBadge } from "./ReservationStatusBadge";
import { RESOLVE_WINDOW, type ResolveWindow } from "@/constants";
import type { Reservation, ReservationStatus } from "@/types/api";

interface Props {
  reservations: Reservation[];
  getResolveWindow: (scheduledAt: string) => ResolveWindow;
  handleResolve: (id: string, status: ReservationStatus) => void;
  resolveMutation: { isPending: boolean };
  showActions: boolean;
}

/**
 * Mobile-optimized view for the Owner Dashboard.
 *
 * Logic:
 * - Renders a list of Cards instead of a table.
 * - Displays reservations, with "Complete" or "No-show" actions while the resolve window is open;
 *   "Arriving soon" before it, "Auto-completing" after it.
 * - Handles empty state rendering.
 */
export function OwnerTableViewMobile({
  reservations,
  getResolveWindow,
  handleResolve,
  resolveMutation,
  showActions,
}: Props) {
  const { t } = useTranslation();
  if (reservations.length === 0) {
    return (
      <>
        <div className="text-center p-8 border rounded-md text-muted-foreground bg-muted/10">
          {t("ownerDashboardNoReservations")}
        </div>
      </>
    );
  }

  return reservations.map((reservation) => {
    const resolveWindow = getResolveWindow(reservation.scheduledAt);
    return (
      <Card key={reservation.id} className="overflow-hidden">
        <CardContent className="p-4 space-y-4">
          <div className="flex justify-between items-start">
            <div>
              <div className="font-semibold text-lg">
                {reservation.customer?.firstname} {reservation.customer?.lastname}
              </div>
              <div className="text-sm text-muted-foreground">{reservation.customer?.email}</div>
            </div>
            <ReservationStatusBadge status={reservation.status} />
          </div>

          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="flex items-center gap-2 p-2 rounded-md bg-muted/50">
              <Calendar className="h-4 w-4 text-primary" />
              <span className="font-medium">
                {format(new Date(reservation.scheduledAt), "MMM d, yyyy")}
              </span>
            </div>
            <div className="flex items-center gap-2 p-2 rounded-md bg-muted/50">
              <Clock className="h-4 w-4 text-primary" />
              <span className="font-medium">
                {format(new Date(reservation.scheduledAt), "HH:mm")}
              </span>
            </div>
            <div className="flex items-center gap-2 p-2 rounded-md bg-muted/50 col-span-2">
              <Users className="h-4 w-4 text-primary" />
              <span className="font-medium">{t("ownerMobilePeopleLabel", { count: reservation.people })}</span>
            </div>
          </div>

          {showActions && resolveWindow === RESOLVE_WINDOW.OPEN && (
            <div className="pt-2 flex flex-wrap justify-evenly gap-3">
              <Button
                variant="outline"
                className="w-32.5 text-green-600 hover:text-green-700 hover:bg-green-50 border-green-200"
                onClick={() => handleResolve(reservation.id, "completed")}
                disabled={resolveMutation.isPending}
              >
                <CheckCircle2 className="mr-2 h-4 w-4" />
                {t("ownerMobileComplete")}
              </Button>
              <Button
                variant="outline"
                className="w-32.5 text-red-600 hover:text-red-700 hover:bg-red-50 border-red-200"
                onClick={() => handleResolve(reservation.id, "no-show")}
                disabled={resolveMutation.isPending}
              >
                <XCircle className="h-4 w-4" />
                {t("ownerMobileNoShow")}
              </Button>
            </div>
          )}
          {showActions && resolveWindow !== RESOLVE_WINDOW.OPEN && (
            <div className="text-center text-xs text-muted-foreground italic pt-2 border-t">
              {resolveWindow === RESOLVE_WINDOW.NOT_YET
                ? t("ownerTableArrivingSoon")
                : t("ownerTableAutoCompleting")}
            </div>
          )}
        </CardContent>
      </Card>
    );
  });
}
