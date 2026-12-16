"use client";

/**
 * Guest filter bar (Details Wave 2 slice 2, Screen F): sticky under
 * the guest-list header — search by name/phone with clear ×, status
 * chips with live partition counts (they sum to All), a meal/table/
 * group row only when the event has that data, and "Showing X of Y"
 * + Clear. All filtering math is the pure leaf
 * (@/lib/shared/guest-filter, slice D-a); this component only
 * renders and calls back. The search query may hold a phone
 * fragment — it stays in page state + URL, never logs/analytics.
 */
import { useLang } from "@/components/LanguageProvider";
import {
  GUEST_STATUS_FILTERS,
  isGuestFilterActive,
  type GuestFilter,
  type GuestFilterOption,
  type GuestFilterOptions,
  type GuestStatusCounts,
  type GuestStatusFilter,
} from "@/lib/shared/guest-filter";

/** Locale digits: Arabic-Indic in AR («عرض ٢٣ من ٢١٤»), Latin in EN. */
export function formatFilterCount(n: number, lang: string): string {
  return n.toLocaleString(lang === "ar" ? "ar-EG" : "en-US");
}

const CHIP_LABEL = {
  all: "guestFilterAll",
  awaiting: "guestFilterAwaiting",
  confirmed: "confirmed",
  declined: "declined",
  arrived: "arrived",
  "needs-approval": "guestFilterNeedsApproval",
} as const;

function SecondarySelect({
  label,
  anyLabel,
  value,
  options,
  optionLabel,
  onChange,
}: {
  label: string;
  anyLabel: string;
  value: string | null;
  options: GuestFilterOption[];
  optionLabel: (value: string) => string;
  onChange: (value: string | null) => void;
}) {
  const { lang } = useLang();
  return (
    <label className="flex min-h-11 items-center gap-2 text-sm">
      <span className="font-semibold">{label}</span>
      <select
        aria-label={label}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)}
        className="min-h-11 max-w-44 rounded-full border bg-transparent px-3 py-2 text-sm"
        style={{ borderColor: "var(--gold-hairline-solid)" }}
      >
        <option value="">{anyLabel}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {optionLabel(option.value)} · {formatFilterCount(option.count, lang)}
          </option>
        ))}
      </select>
    </label>
  );
}

export default function GuestFilterBar({
  filter,
  onFilterChange,
  counts,
  options,
  shown,
  total,
  mealLabel,
}: {
  filter: GuestFilter;
  onFilterChange: (filter: GuestFilter) => void;
  counts: GuestStatusCounts;
  options: GuestFilterOptions;
  shown: number;
  total: number;
  /** Display name for a stored meal value, in the current language. */
  mealLabel: (meal: string) => string;
}) {
  const { dict, lang } = useLang();
  const active = isGuestFilterActive(filter);
  const hasSecondary =
    options.meals !== null || options.tables !== null || options.groups !== null;

  return (
    <div
      className="sticky top-0 z-20 -mx-5 mt-4 border-y px-5 py-3"
      style={{
        background: "var(--neutral-1)",
        borderColor: "var(--gold-hairline)",
      }}
    >
      <div className="relative">
        <input
          type="search"
          value={filter.query}
          onChange={(e) => onFilterChange({ ...filter, query: e.target.value })}
          placeholder={dict.guestFilterSearch}
          aria-label={dict.guestFilterSearch}
          className="min-h-11 w-full rounded-full border bg-transparent py-2 pe-11 ps-4 text-sm"
          style={{ borderColor: "var(--gold-hairline-solid)" }}
        />
        {filter.query !== "" && (
          <button
            type="button"
            aria-label={dict.guestFilterClearSearch}
            onClick={() => onFilterChange({ ...filter, query: "" })}
            className="absolute end-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-lg"
          >
            ×
          </button>
        )}
      </div>

      {/* Status chips: scroll on a phone, one line on desktop.
          44px targets; counts are the partition (sum to All). */}
      <div
        className="mt-2 flex gap-2 overflow-x-auto pb-1 lg:flex-wrap lg:overflow-visible"
        role="group"
        aria-label={dict.guests}
      >
        {GUEST_STATUS_FILTERS.map((status: GuestStatusFilter) => {
          const selected = filter.status === status;
          return (
            <button
              key={status}
              type="button"
              aria-pressed={selected}
              onClick={() => onFilterChange({ ...filter, status })}
              className="min-h-11 shrink-0 whitespace-nowrap rounded-full border px-4 py-2 text-sm font-semibold"
              style={
                selected
                  ? { background: "var(--chrome-accent-solid)", color: "var(--ink-on-gold)", borderColor: "var(--chrome-accent-solid)" }
                  : { borderColor: "var(--gold-hairline-solid)" }
              }
            >
              {dict[CHIP_LABEL[status]]}{" "}
              <span className="tabular-nums">
                {formatFilterCount(counts[status], lang)}
              </span>
            </button>
          );
        })}
      </div>

      {hasSecondary && (
        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
          {options.meals !== null && (
            <SecondarySelect
              label={dict.guestFilterMeal}
              anyLabel={dict.guestFilterAnyMeal}
              value={filter.meal}
              options={options.meals}
              optionLabel={mealLabel}
              onChange={(meal) => onFilterChange({ ...filter, meal })}
            />
          )}
          {options.tables !== null && (
            <SecondarySelect
              label={dict.guestFilterTable}
              anyLabel={dict.guestFilterAnyTable}
              value={filter.table}
              options={options.tables}
              optionLabel={(table) => table}
              onChange={(table) => onFilterChange({ ...filter, table })}
            />
          )}
          {options.groups !== null && (
            <SecondarySelect
              label={dict.group}
              anyLabel={dict.guestFilterAnyGroup}
              value={filter.group}
              options={options.groups}
              optionLabel={(group) => group}
              onChange={(group) => onFilterChange({ ...filter, group })}
            />
          )}
        </div>
      )}

      <div className="mt-1 flex min-h-11 flex-wrap items-center gap-3 text-sm">
        <span aria-live="polite">
          {dict.guestFilterShowing
            .replace("{shown}", formatFilterCount(shown, lang))
            .replace("{total}", formatFilterCount(total, lang))}
        </span>
        {active && (
          <button
            type="button"
            onClick={() =>
              onFilterChange({
                query: "",
                status: "all",
                meal: null,
                table: null,
                group: null,
              })
            }
            className="min-h-11 rounded-full border px-4 py-2 font-semibold"
            style={{ borderColor: "var(--gold-hairline-solid)" }}
          >
            {dict.guestFilterClear}
          </button>
        )}
      </div>
    </div>
  );
}
