import { useTranslation } from "react-i18next";
import { format } from "date-fns";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
 * Tablet/desktop table view for the Owner Dashboard.
 *
 * Logic:
 * - Renders a full data table with customer, date/time, party size, and status columns.
 * - Displays "Complete" and "No-show" action buttons while the resolve window is open;
 *   "Arriving soon" before it, "Auto-completing" after it.
 * - Handles empty state rendering via a full-width table row.
 */
export function OwnerTableViewTabletDesktop({
  reservations,
  getResolveWindow,
  handleResolve,
  resolveMutation,
  showActions,
}: Props) {
  const { t } = useTranslation();
  return (
    <>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("ownerTableColumnCustomer")}</TableHead>
            <TableHead>{t("ownerTableColumnDate")} & {t("ownerTableColumnTime")}</TableHead>
            <TableHead>{t("ownerTableColumnPeople")}</TableHead>
            <TableHead>{t("ownerTableColumnStatus")}</TableHead>
            {showActions && <TableHead className="text-right">{t("ownerTableColumnActions")}</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {reservations.length === 0 ? (
            <TableRow>
              <TableCell colSpan={showActions ? 5 : 4} className="h-24 text-center">
                {t("ownerDashboardNoReservations")}
              </TableCell>
            </TableRow>
          ) : (
            reservations.map((reservation) => (
              <TableRow key={reservation.id}>
                <TableCell>
                  <div className="font-medium">
                    {reservation.customer?.firstname} {reservation.customer?.lastname}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {reservation.customer?.email}
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex flex-col gap-1 text-sm">
                    <div className="flex items-center gap-2">
                      <Calendar className="h-3 w-3" />
                      {format(new Date(reservation.scheduledAt), "MMM d, yyyy")}
                    </div>
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <Clock className="h-3 w-3" />
                      {format(new Date(reservation.scheduledAt), "HH:mm")}
                    </div>
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-muted-foreground" />
                    {reservation.people}
                  </div>
                </TableCell>
                <TableCell>
                  <ReservationStatusBadge status={reservation.status} />
                </TableCell>
                <TableCell className="text-right">
                  {showActions &&
                    (getResolveWindow(reservation.scheduledAt) === RESOLVE_WINDOW.OPEN ? (
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="outline"
                          className="w-32.5 text-green-600 hover:text-green-700 hover:bg-green-50"
                          onClick={() => handleResolve(reservation.id, "completed")}
                          disabled={resolveMutation.isPending}
                        >
                          <CheckCircle2 className="mr-2 h-4 w-4" />
                          {t("ownerMobileComplete")}
                        </Button>
                        <Button
                          variant="outline"
                          className="w-32.5 text-red-600 hover:text-red-700 hover:bg-red-50"
                          onClick={() => handleResolve(reservation.id, "no-show")}
                          disabled={resolveMutation.isPending}
                        >
                          <XCircle className="h-4 w-4" />
                          {t("ownerMobileNoShow")}
                        </Button>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground italic">
                        {getResolveWindow(reservation.scheduledAt) === RESOLVE_WINDOW.NOT_YET
                          ? t("ownerTableArrivingSoon")
                          : t("ownerTableAutoCompleting")}
                      </span>
                    ))}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </>
  );
}
