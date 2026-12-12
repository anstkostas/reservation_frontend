/**
 * Unit tests for features/reservations/dateRange.ts — owner quick-pick days and the API instant range.
 * Type: unit (pure functions, `now` injected; local time zone of the test runner).
 * Oracle: reservation-list-filters plan D3 (days in browser local time; `from` = start of the first day,
 *   `to` = start of the day AFTER the last day — `to` exclusive; either end may be omitted) and the preset
 *   table in Phase 3.2 (weeks start Monday). Expected days are written as literal local dates, not computed.
 * Covers: every day preset for now = Thu 10 Dec 2026 15:00 local; toInstantRange full range, single day,
 *   only fromDay, only toDay, empty.
 */
import { DATE_PRESET, type DayPreset } from "@/constants";
import { getPresetDays, toInstantRange } from "@/features/reservations/dateRange";

/** Thursday 10 December 2026, 15:00 local time. */
const NOW = new Date(2026, 11, 10, 15, 0);

/** Local midnight of the given December 2026 day (or another month via monthIndex). */
function localDay(day: number, monthIndex = 11): Date {
  return new Date(2026, monthIndex, day);
}

describe("getPresetDays", () => {
  it.each<[DayPreset, Date, Date]>([
    [DATE_PRESET.TODAY, localDay(10), localDay(10)],
    [DATE_PRESET.TOMORROW, localDay(11), localDay(11)],
    // Mon-based week: Thu 10 → Sun 13
    [DATE_PRESET.THIS_WEEK, localDay(10), localDay(13)],
    [DATE_PRESET.NEXT_7_DAYS, localDay(10), localDay(16)],
    [DATE_PRESET.YESTERDAY, localDay(9), localDay(9)],
    [DATE_PRESET.LAST_7_DAYS, localDay(4), localDay(10)],
    // 30 days ending today: 11 Nov … 10 Dec
    [DATE_PRESET.LAST_30_DAYS, localDay(11, 10), localDay(10)],
  ])("%s → %s … %s", (preset, fromDay, toDay) => {
    expect(getPresetDays(preset, NOW)).toEqual({ fromDay, toDay });
  });

  it("this-week on a Sunday is just that Sunday", () => {
    const sunday = new Date(2026, 11, 13, 9, 0);

    expect(getPresetDays(DATE_PRESET.THIS_WEEK, sunday)).toEqual({ fromDay: localDay(13), toDay: localDay(13) });
  });
});

describe("toInstantRange", () => {
  it("from = start of the first day, to = start of the day after the last day", () => {
    expect(toInstantRange({ fromDay: localDay(4), toDay: localDay(10) })).toEqual({
      from: localDay(4).toISOString(),
      to: localDay(11).toISOString(),
    });
  });

  it("a single day spans exactly that day", () => {
    expect(toInstantRange({ fromDay: localDay(10), toDay: localDay(10) })).toEqual({
      from: localDay(10).toISOString(),
      to: localDay(11).toISOString(),
    });
  });

  it("ignores the time of day on the picked dates", () => {
    expect(toInstantRange({ fromDay: new Date(2026, 11, 4, 18, 30), toDay: new Date(2026, 11, 10, 23, 59) })).toEqual({
      from: localDay(4).toISOString(),
      to: localDay(11).toISOString(),
    });
  });

  it("only fromDay → no to", () => {
    expect(toInstantRange({ fromDay: localDay(10) })).toEqual({ from: localDay(10).toISOString(), to: undefined });
  });

  it("only toDay → no from", () => {
    expect(toInstantRange({ toDay: localDay(10) })).toEqual({ from: undefined, to: localDay(11).toISOString() });
  });

  it("no days → neither end", () => {
    expect(toInstantRange({})).toEqual({ from: undefined, to: undefined });
  });
});
