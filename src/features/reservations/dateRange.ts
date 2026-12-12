import { addDays, endOfWeek, startOfDay } from "date-fns";
import { DATE_PRESET, type DayPreset } from "@/constants";

/** A range of local calendar days; both ends inclusive (as the owner picked them). */
export interface DayRange {
  fromDay: Date;
  toDay: Date;
}

/** The range as the API wants it: ISO instants, `from` inclusive, `to` exclusive. Either end may be absent. */
export interface InstantRange {
  from?: string;
  to?: string;
}

/**
 * Resolves a day preset to the local calendar days it covers, relative to `now`.
 * Weeks start on Monday, so "this week" runs from today to this week's Sunday.
 *
 * @param {DayPreset} preset - A quick pick that maps to fixed days (not to-resolve / custom)
 * @param {Date} now - Current time, injected so the result is testable
 * @returns {DayRange} First and last day (both inclusive), each at local midnight
 */
export function getPresetDays(preset: DayPreset, now: Date): DayRange {
  const today = startOfDay(now);
  switch (preset) {
    case DATE_PRESET.TODAY:
      return { fromDay: today, toDay: today };
    case DATE_PRESET.TOMORROW:
      return { fromDay: addDays(today, 1), toDay: addDays(today, 1) };
    case DATE_PRESET.THIS_WEEK:
      return { fromDay: today, toDay: startOfDay(endOfWeek(today, { weekStartsOn: 1 })) };
    case DATE_PRESET.NEXT_7_DAYS:
      return { fromDay: today, toDay: addDays(today, 6) };
    case DATE_PRESET.YESTERDAY:
      return { fromDay: addDays(today, -1), toDay: addDays(today, -1) };
    case DATE_PRESET.LAST_7_DAYS:
      return { fromDay: addDays(today, -6), toDay: today };
    case DATE_PRESET.LAST_30_DAYS:
      return { fromDay: addDays(today, -29), toDay: today };
  }
}

/**
 * Converts picked local days to the API's instant range (D3): `from` = start of the first day,
 * `to` = start of the day AFTER the last day, so the whole last day is included with an exclusive `to`.
 * Uses the browser's local time zone.
 *
 * @param {Partial<DayRange>} days - First and/or last picked day (inclusive)
 * @returns {InstantRange} ISO `from` / `to`; an end is omitted when its day is missing
 */
export function toInstantRange({ fromDay, toDay }: Partial<DayRange>): InstantRange {
  return {
    from: fromDay ? startOfDay(fromDay).toISOString() : undefined,
    to: toDay ? startOfDay(addDays(toDay, 1)).toISOString() : undefined,
  };
}
