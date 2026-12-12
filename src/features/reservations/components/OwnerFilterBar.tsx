import { useTranslation } from "react-i18next";
import { SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { countActiveFilters } from "@/features/reservations/useOwnerFilters";
import { OwnerFilterControls, type OwnerFilterControlsProps } from "./OwnerFilterControls";

type OwnerFilterBarProps = Omit<OwnerFilterControlsProps, "layout">;

/**
 * Responsive wrapper for one tab's filters (D11): a row of controls from `md` up; on phones a
 * "Filters (n)" button that opens the same controls, stacked, in a bottom sheet.
 */
export function OwnerFilterBar(props: OwnerFilterBarProps) {
  const { t } = useTranslation();
  const activeCount = countActiveFilters(props.filter);

  return (
    <div className="mb-4">
      <div className="hidden md:block">
        <OwnerFilterControls {...props} layout="row" />
      </div>

      <div className="md:hidden">
        <Sheet>
          <SheetTrigger asChild>
            <Button variant="outline" size="sm">
              <SlidersHorizontal className="mr-1 h-4 w-4" />
              {t("ownerFilterButton")}
              {activeCount > 0 && ` (${activeCount})`}
            </Button>
          </SheetTrigger>
          {/* no description text: aria-describedby={undefined} tells Radix that is intended */}
          <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto" aria-describedby={undefined}>
            {/* dismiss at the top, so it's reachable without scrolling past the calendar */}
            <SheetHeader className="flex-row items-center justify-between space-y-0">
              <SheetTitle>{t("ownerFilterButton")}</SheetTitle>
              <SheetClose asChild>
                <Button variant="ghost" size="icon" aria-label={t("closeButton")}>
                  <X className="h-4 w-4" />
                </Button>
              </SheetClose>
            </SheetHeader>
            <div className="mt-4">
              <OwnerFilterControls {...props} layout="stacked" />
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </div>
  );
}
