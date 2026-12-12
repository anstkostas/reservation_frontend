import { useTranslation } from "react-i18next";
import type { DateRange } from "react-day-picker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  DATE_PRESET,
  HISTORY_PRESETS,
  HISTORY_STATUS_FILTER,
  OWNER_TAB,
  UPCOMING_PRESETS,
  type DatePreset,
  type HistoryStatusFilter,
  type OwnerTab,
} from "@/constants";
import { cn } from "@/lib/utils";
import type { TabFilter } from "@/features/reservations/useOwnerFilters";
import { DateRangePicker } from "./DateRangePicker";

/** Radix Select can't hold an empty value, so "All" uses this sentinel and maps to "no status param". */
const STATUS_ALL = "all";

const PRESET_LABEL_KEYS: Record<Exclude<DatePreset, typeof DATE_PRESET.CUSTOM>, string> = {
  [DATE_PRESET.TO_RESOLVE]: "ownerFilterNeedsResolving",
  [DATE_PRESET.TODAY]: "ownerFilterToday",
  [DATE_PRESET.TOMORROW]: "ownerFilterTomorrow",
  [DATE_PRESET.THIS_WEEK]: "ownerFilterThisWeek",
  [DATE_PRESET.NEXT_7_DAYS]: "ownerFilterNext7Days",
  [DATE_PRESET.YESTERDAY]: "ownerFilterYesterday",
  [DATE_PRESET.LAST_7_DAYS]: "ownerFilterLast7Days",
  [DATE_PRESET.LAST_30_DAYS]: "ownerFilterLast30Days",
};

const STATUS_LABEL_KEYS: Record<HistoryStatusFilter, string> = {
  [HISTORY_STATUS_FILTER.COMPLETED]: "statusCompleted",
  [HISTORY_STATUS_FILTER.NO_SHOW]: "statusNoShow",
  [HISTORY_STATUS_FILTER.CANCELED]: "statusCanceled",
};

export interface OwnerFilterControlsProps {
  tab: OwnerTab;
  filter: TabFilter;
  onChange: (filter: TabFilter) => void;
  /** Reservations waiting to be resolved; shown on the "Needs resolving" pick when > 0. */
  toResolveCount: number;
  /** "row" = desktop bar (calendar in a popover); "stacked" = phone sheet (calendar inline). */
  layout: "row" | "stacked";
}

/**
 * The owner dashboard's per-tab filter controls: quick picks, a custom day range, the History status
 * select and Clear. Every choice replaces only the range part or only the status part of the tab's filter,
 * so a range and "Needs resolving" never coexist (D6).
 */
export function OwnerFilterControls({ tab, filter, onChange, toResolveCount, layout }: OwnerFilterControlsProps) {
  const { t } = useTranslation();
  const presets = tab === OWNER_TAB.UPCOMING ? UPCOMING_PRESETS : HISTORY_PRESETS;
  const hasAnyFilter = Boolean(filter.preset || filter.status);

  // Picking the selected preset again turns it off.
  const handlePreset = (preset: Exclude<DatePreset, typeof DATE_PRESET.CUSTOM>) => {
    onChange({ status: filter.status, preset: filter.preset === preset ? undefined : preset });
  };

  // Called only by the picker's Apply, which needs a first day; the guard just narrows react-day-picker's
  // optional `from`. Removing a range is the Clear button's job.
  const handleCustomRange = (range: DateRange) => {
    if (!range.from) return;
    // Apply after a single day click gives only `from`: that is a one-day range
    onChange({
      status: filter.status,
      preset: DATE_PRESET.CUSTOM,
      customFromDay: range.from,
      customToDay: range.to ?? range.from,
    });
  };

  const handleStatus = (value: string) => {
    const status = Object.values(HISTORY_STATUS_FILTER).find((candidate) => candidate === value);
    onChange({ ...filter, status });
  };

  return (
    <div
      className={cn(
        "flex gap-2",
        // stacked (sheet): full-width buttons on phones only; from sm up they wrap at their natural width
        layout === "row" ? "flex-wrap items-center" : "flex-col items-stretch sm:flex-row sm:flex-wrap sm:items-start"
      )}
    >
      {/* `contents`: the quick picks stay direct items of the row / phone column. In the sheet from sm they get
          their own full-width row, so Date range, Status and Clear start together on the line below. */}
      <div className={cn("contents", layout === "stacked" && "sm:flex sm:basis-full sm:flex-wrap sm:gap-2")}>
        {presets.map((preset) => {
          const isSelected = filter.preset === preset;
          const showCount = preset === DATE_PRESET.TO_RESOLVE && toResolveCount > 0;
          return (
            <Button
              key={preset}
              variant={isSelected ? "default" : "outline"}
              size="sm"
              aria-pressed={isSelected}
              onClick={() => handlePreset(preset)}
            >
              {t(PRESET_LABEL_KEYS[preset])}
              {showCount && (
                <Badge variant="destructive" className="ml-1 px-1.5 py-0">
                  {toResolveCount}
                </Badge>
              )}
            </Button>
          );
        })}
      </div>

      <DateRangePicker
        fromDay={filter.preset === DATE_PRESET.CUSTOM ? filter.customFromDay : undefined}
        toDay={filter.preset === DATE_PRESET.CUSTOM ? filter.customToDay : undefined}
        isSelected={filter.preset === DATE_PRESET.CUSTOM}
        onSelect={handleCustomRange}
        inline={layout === "stacked"}
      />

      {tab === OWNER_TAB.HISTORY && (
        <Select value={filter.status ?? STATUS_ALL} onValueChange={handleStatus}>
          <SelectTrigger
            className={cn("h-8", layout === "row" ? "w-40" : "w-full sm:w-48")}
            aria-label={t("ownerFilterStatus")}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={STATUS_ALL}>{t("ownerFilterStatusAll")}</SelectItem>
            {Object.values(HISTORY_STATUS_FILTER).map((status) => (
              <SelectItem key={status} value={status}>
                {t(STATUS_LABEL_KEYS[status])}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

      {hasAnyFilter && (
        <Button variant="ghost" size="sm" onClick={() => onChange({})}>
          {t("ownerFilterClear")}
        </Button>
      )}
    </div>
  );
}
