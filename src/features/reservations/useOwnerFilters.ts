import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { format, isValid, parse } from "date-fns";
import {
  DATE_PRESET,
  HISTORY_PRESETS,
  HISTORY_STATUS_FILTER,
  OWNER_TAB,
  ReservationView,
  UPCOMING_PRESETS,
  type DatePreset,
  type HistoryStatusFilter,
  type OwnerTab,
} from "@/constants";
import { getPresetDays, toInstantRange } from "./dateRange";

/** One tab's filter choice. `custom*Day` are local days (both inclusive), used only with the custom preset. */
export interface TabFilter {
  preset?: DatePreset;
  customFromDay?: Date;
  customToDay?: Date;
  status?: HistoryStatusFilter;
}

/** What one tab's query sends, on top of the shared search. */
export interface OwnerTabQueryParams {
  view: ReservationView;
  from?: string;
  to?: string;
  status?: HistoryStatusFilter;
}

/** The result of {@link useOwnerFilters}. */
export interface OwnerFilters {
  activeTab: OwnerTab;
  setActiveTab: (tab: OwnerTab) => void;
  filters: Record<OwnerTab, TabFilter>;
  setTabFilter: (tab: OwnerTab, filter: TabFilter) => void;
  queryParams: Record<OwnerTab, OwnerTabQueryParams>;
}

// URL day format (D10): local calendar date, `to` is the last day (inclusive)
const URL_DAY_FORMAT = "yyyy-MM-dd";

const TAB_VIEW: Record<OwnerTab, ReservationView> = {
  [OWNER_TAB.UPCOMING]: ReservationView.Upcoming,
  [OWNER_TAB.HISTORY]: ReservationView.History,
};

const TAB_PRESETS: Record<OwnerTab, readonly DatePreset[]> = {
  [OWNER_TAB.UPCOMING]: [...UPCOMING_PRESETS, DATE_PRESET.CUSTOM],
  [OWNER_TAB.HISTORY]: [...HISTORY_PRESETS, DATE_PRESET.CUSTOM],
};

/**
 * Counts the filters set on one tab (range/preset and status), for the phone "Filters" button.
 *
 * @param {TabFilter} filter - The tab's filter
 * @returns {number} 0, 1 or 2
 */
export function countActiveFilters(filter: TabFilter): number {
  return (filter.preset ? 1 : 0) + (filter.status ? 1 : 0);
}

/**
 * Turns one tab's filter into the params its list query sends (D3–D6, D8). Pure: `now` is injected.
 * - to-resolve → the server's to-resolve view, no range.
 * - a day preset / custom range → `from`/`to` instants; History status → `status`.
 *
 * @param {OwnerTab} tab - Which tab the filter belongs to
 * @param {TabFilter} filter - That tab's filter
 * @param {Date} now - Current time, the reference for day presets
 * @returns {OwnerTabQueryParams} view plus optional from / to / status
 */
export function toOwnerTabQueryParams(tab: OwnerTab, filter: TabFilter, now: Date): OwnerTabQueryParams {
  const status = tab === OWNER_TAB.HISTORY ? filter.status : undefined;
  const { preset } = filter;

  if (!preset) return { view: TAB_VIEW[tab], status };
  if (preset === DATE_PRESET.TO_RESOLVE) return { view: ReservationView.ToResolve };
  if (preset === DATE_PRESET.CUSTOM) {
    return { view: TAB_VIEW[tab], ...toInstantRange({ fromDay: filter.customFromDay, toDay: filter.customToDay }), status };
  }
  return { view: TAB_VIEW[tab], ...toInstantRange(getPresetDays(preset, now)), status };
}

/** Parses a `yyyy-MM-dd` URL value to a local day; anything else → undefined. */
function parseUrlDay(value: string | null): Date | undefined {
  if (!value) return undefined;
  const day = parse(value, URL_DAY_FORMAT, new Date());
  return isValid(day) ? day : undefined;
}

/** Reads the active tab and its filter from the URL; unknown or invalid values fall back to defaults. */
function readUrl(params: URLSearchParams): { tab: OwnerTab; filter: TabFilter } {
  const tab = params.get("tab") === OWNER_TAB.HISTORY ? OWNER_TAB.HISTORY : OWNER_TAB.UPCOMING;
  const filter: TabFilter = {};

  const preset = TAB_PRESETS[tab].find((candidate) => candidate === params.get("preset"));
  if (preset === DATE_PRESET.CUSTOM) {
    const fromDay = parseUrlDay(params.get("from"));
    // a custom range needs at least its first day; a missing last day means a single day
    if (fromDay) {
      filter.preset = preset;
      filter.customFromDay = fromDay;
      filter.customToDay = parseUrlDay(params.get("to")) ?? fromDay;
    }
  } else if (preset) {
    filter.preset = preset;
  }

  if (tab === OWNER_TAB.HISTORY) {
    filter.status = Object.values(HISTORY_STATUS_FILTER).find((candidate) => candidate === params.get("status"));
  }
  return { tab, filter };
}

/** Writes the active tab and only its own filter (D10). Search is never in the URL. */
function toUrl(tab: OwnerTab, filter: TabFilter): URLSearchParams {
  const params = new URLSearchParams({ tab });
  if (filter.preset) params.set("preset", filter.preset);
  if (filter.preset === DATE_PRESET.CUSTOM && filter.customFromDay) {
    params.set("from", format(filter.customFromDay, URL_DAY_FORMAT));
    if (filter.customToDay) params.set("to", format(filter.customToDay, URL_DAY_FORMAT));
  }
  if (tab === OWNER_TAB.HISTORY && filter.status) params.set("status", filter.status);
  return params;
}

/**
 * Owner dashboard filter state: the active tab plus a separate range/status choice per tab (D9),
 * mirrored to the URL for the active tab only (D10).
 *
 * Logic:
 * - The URL is read once, on mount, to seed the active tab and its filter; afterwards React state is the
 *   source of truth and the URL is rewritten with `replace` so the back button isn't spammed.
 * - Query params are recomputed only when a tab's filter changes: `new Date()` inside the memo keeps the
 *   query key stable between renders (a fresh "now" each render would refetch forever).
 *
 * @returns {OwnerFilters} Active tab, per-tab filters, setters, and each tab's query params
 */
export function useOwnerFilters(): OwnerFilters {
  const [searchParams, setSearchParams] = useSearchParams();
  const [initial] = useState(() => readUrl(searchParams));
  const [activeTab, setActiveTab] = useState<OwnerTab>(initial.tab);
  const [filters, setFilters] = useState<Record<OwnerTab, TabFilter>>(() => ({
    [OWNER_TAB.UPCOMING]: initial.tab === OWNER_TAB.UPCOMING ? initial.filter : {},
    [OWNER_TAB.HISTORY]: initial.tab === OWNER_TAB.HISTORY ? initial.filter : {},
  }));

  const setTabFilter = useCallback((tab: OwnerTab, filter: TabFilter) => {
    setFilters((current) => ({ ...current, [tab]: filter }));
  }, []);

  const activeFilter = filters[activeTab];
  useEffect(() => {
    setSearchParams(toUrl(activeTab, activeFilter), { replace: true });
  }, [activeTab, activeFilter, setSearchParams]);

  const upcomingFilter = filters[OWNER_TAB.UPCOMING];
  const historyFilter = filters[OWNER_TAB.HISTORY];
  const upcomingParams = useMemo(
    () => toOwnerTabQueryParams(OWNER_TAB.UPCOMING, upcomingFilter, new Date()),
    [upcomingFilter]
  );
  const historyParams = useMemo(
    () => toOwnerTabQueryParams(OWNER_TAB.HISTORY, historyFilter, new Date()),
    [historyFilter]
  );

  return {
    activeTab,
    setActiveTab,
    filters,
    setTabFilter,
    queryParams: { [OWNER_TAB.UPCOMING]: upcomingParams, [OWNER_TAB.HISTORY]: historyParams },
  };
}
