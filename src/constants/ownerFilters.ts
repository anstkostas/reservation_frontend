/** Owner dashboard tabs — also the `tab` URL param values. */
export const OWNER_TAB = {
  UPCOMING: "upcoming",
  HISTORY: "history",
} as const;

export type OwnerTab = (typeof OWNER_TAB)[keyof typeof OWNER_TAB];

/**
 * Owner dashboard quick picks. Day presets become a `from`/`to` range (see features/reservations/dateRange.ts);
 * `to-resolve` switches the Upcoming tab to the server's "needs resolving" view; `custom` is a calendar range.
 * Values double as the `preset` URL param, so "today" is recomputed on every reload.
 */
export const DATE_PRESET = {
  TO_RESOLVE: "to-resolve",
  TODAY: "today",
  TOMORROW: "tomorrow",
  THIS_WEEK: "this-week",
  NEXT_7_DAYS: "next-7-days",
  YESTERDAY: "yesterday",
  LAST_7_DAYS: "last-7-days",
  LAST_30_DAYS: "last-30-days",
  CUSTOM: "custom",
} as const;

export type DatePreset = (typeof DATE_PRESET)[keyof typeof DATE_PRESET];

/** The presets that map to a fixed day range relative to today (everything except to-resolve and custom). */
export type DayPreset = Exclude<DatePreset, typeof DATE_PRESET.TO_RESOLVE | typeof DATE_PRESET.CUSTOM>;

/** Quick picks shown on the Upcoming tab, in display order (Custom is rendered separately). */
export const UPCOMING_PRESETS = [
  DATE_PRESET.TO_RESOLVE,
  DATE_PRESET.TODAY,
  DATE_PRESET.TOMORROW,
  DATE_PRESET.THIS_WEEK,
  DATE_PRESET.NEXT_7_DAYS,
] as const satisfies readonly DatePreset[];

/** Quick picks shown on the History tab, in display order (Custom is rendered separately). */
export const HISTORY_PRESETS = [
  DATE_PRESET.YESTERDAY,
  DATE_PRESET.LAST_7_DAYS,
  DATE_PRESET.LAST_30_DAYS,
] as const satisfies readonly DatePreset[];

/** History tab status filter — the backend's `status` param wire values (only valid with view=history). */
export const HISTORY_STATUS_FILTER = {
  COMPLETED: "completed",
  NO_SHOW: "no-show",
  CANCELED: "canceled",
} as const;

export type HistoryStatusFilter = (typeof HISTORY_STATUS_FILTER)[keyof typeof HISTORY_STATUS_FILTER];
