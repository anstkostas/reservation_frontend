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
  /** Called only when the owner presses Apply, with the range picked in the calendar. */
  onSelect: (range: DateRange) => void;
  /** true → the button expands the calendar in place (phone/tablet sheet); false → opens it in a popover (desktop row). */
  inline: boolean;
}

/**
 * The owner's day-range picker (D14): Monday-first, Greek month/day names when the UI is Greek.
 * The button shows the applied range once one is picked; the calendar stays hidden until the button is pressed.
 *
 * Logic:
 * - Day clicks only change a local draft; Apply sends it (one fetch for the whole range), Cancel or closing
 *   the calendar discards it. Without the draft, the first click of a range would already fetch.
 * - Opening the calendar starts the draft from the applied range, so a reopen shows what is in effect.
 */
export function DateRangePicker({ fromDay, toDay, isSelected, onSelect, inline }: DateRangePickerProps) {
  const { t, i18n } = useTranslation();
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange | undefined>(undefined);
  // react-day-picker v10 ships its own locale objects (date-fns locales + calendar labels); they also work with date-fns format
  const locale = i18n.language.startsWith("el") ? el : enUS;

  const handleOpenChange = (open: boolean) => {
    if (open) setDraft(fromDay ? { from: fromDay, to: toDay } : undefined);
    setIsCalendarOpen(open);
  };

  const handleApply = () => {
    if (!draft?.from) return;
    onSelect(draft);
    setIsCalendarOpen(false);
  };

  const label = getRangeLabel(fromDay, toDay, locale) ?? t("ownerFilterDateRange");
  const calendar = (
    // w-fit: the panel is as wide as the calendar, so Cancel/Apply end at its edge instead of the sheet's
    <div className="w-fit">
      <Calendar
        mode="range"
        weekStartsOn={1}
        locale={locale}
        selected={draft}
        onSelect={setDraft}
        defaultMonth={fromDay}
      />
      <div className="flex justify-end gap-2 border-t p-3">
        <Button variant="ghost" size="sm" onClick={() => setIsCalendarOpen(false)}>
          {t("cancelButton")}
        </Button>
        {/* nothing to apply until a first day is picked */}
        <Button size="sm" disabled={!draft?.from} onClick={handleApply}>
          {t("ownerFilterApply")}
        </Button>
      </div>
    </div>
  );
  const triggerProps = {
    variant: isSelected ? ("default" as const) : ("outline" as const),
    size: "sm" as const,
    "aria-pressed": isSelected,
    // Fixed width: the label changes length ("Date range" ↔ "28 Dec – 3 Jan"), and a resizing trigger moves
    // the calendar anchored to it. w-48 fits the longest label (Greek "Εύρος ημερομηνιών") plus the icon.
    // In the phone sheet (inline) the controls are full width below sm, like the other buttons there.
    className: inline ? "w-full sm:w-48" : "w-48",
  };
  const triggerContent = (
    <>
      <CalendarDays className="mr-1 h-4 w-4" />
      <span className="truncate">{label}</span>
    </>
  );

  if (inline) {
    return (
      <>
        <Button {...triggerProps} aria-expanded={isCalendarOpen} onClick={() => handleOpenChange(!isCalendarOpen)}>
          {triggerContent}
        </Button>
        {/* Phone (column): centered right under the button. From sm (wrapping row): order-last + basis-full move
            it to its own line after Status / Clear, so those stay next to the button instead of below a tall row. */}
        {isCalendarOpen && <div className="self-center sm:order-last sm:basis-full sm:self-start">{calendar}</div>}
      </>
    );
  }

  return (
    <Popover open={isCalendarOpen} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button {...triggerProps}>{triggerContent}</Button>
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
