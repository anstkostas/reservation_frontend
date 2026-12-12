import { useState } from "react";
import { format } from "date-fns";
import { useTranslation } from "react-i18next";
import { CalendarDays } from "lucide-react";
import type { DateRange } from "react-day-picker";
import { el } from "react-day-picker/locale/el";
import { enUS } from "react-day-picker/locale/en-US";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

interface DateRangePickerProps {
  fromDay: Date | undefined;
  toDay: Date | undefined;
  isSelected: boolean;
  onSelect: (range: DateRange | undefined) => void;
  /** true → the button expands the calendar in place (phone/tablet sheet); false → opens it in a popover (desktop row). */
  inline: boolean;
}

/**
 * The owner's day-range picker (D14): Monday-first, Greek month/day names when the UI is Greek.
 * The button shows the chosen range once one is picked; the calendar stays hidden until the button is pressed.
 */
export function DateRangePicker({ fromDay, toDay, isSelected, onSelect, inline }: DateRangePickerProps) {
  const { t, i18n } = useTranslation();
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  // react-day-picker v10 ships its own locale objects (date-fns locales + calendar labels); they also work with date-fns format
  const locale = i18n.language.startsWith("el") ? el : enUS;

  const label = getRangeLabel(fromDay, toDay, locale) ?? t("ownerFilterDateRange");
  const calendar = (
    <Calendar
      mode="range"
      weekStartsOn={1}
      locale={locale}
      selected={{ from: fromDay, to: toDay }}
      onSelect={onSelect}
      defaultMonth={fromDay}
    />
  );
  const triggerProps = {
    variant: isSelected ? ("default" as const) : ("outline" as const),
    size: "sm" as const,
    "aria-pressed": isSelected,
  };

  if (inline) {
    return (
      <>
        <Button {...triggerProps} aria-expanded={isCalendarOpen} onClick={() => setIsCalendarOpen((open) => !open)}>
          <CalendarDays className="mr-1 h-4 w-4" />
          {label}
        </Button>
        {/* basis-full: the calendar takes its own line under the buttons instead of squeezing into the row */}
        {isCalendarOpen && <div className="basis-full">{calendar}</div>}
      </>
    );
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button {...triggerProps}>
          <CalendarDays className="mr-1 h-4 w-4" />
          {label}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        {calendar}
      </PopoverContent>
    </Popover>
  );
}

/** "3 Dec – 9 Dec", or "3 Dec" for a single day; undefined when nothing is picked. */
function getRangeLabel(fromDay: Date | undefined, toDay: Date | undefined, locale: typeof enUS): string | undefined {
  if (!fromDay) return undefined;
  const first = format(fromDay, "d MMM", { locale });
  if (!toDay || toDay.getTime() === fromDay.getTime()) return first;
  return `${first} – ${format(toDay, "d MMM", { locale })}`;
}
