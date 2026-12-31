"use client";

/**
 * Guest filter bar (Details Wave 2 slice 2, Screen F; Design40 S2):
 * sticky under the guest-list header — search by name/phone with
 * clear ×, status chips for the queues that exist (empty buckets
 * absent; counts live once in GuestsSummary, never repeated here —
 * the access chip alone carries its count, its one home since the
 * AccessRequests card merged into this chip + the in-row badge),
 * a meal/table/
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
        style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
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
  accessCount = 0,
  accessOnly = false,
  onAccessToggle,
  onAddGuests,
  addOpen = false,
}: {
  filter: GuestFilter;
  onFilterChange: (filter: GuestFilter) => void;
  counts: GuestStatusCounts;
  options: GuestFilterOptions;
  shown: number;
  total: number;
  /** Display name for a stored meal value, in the current language. */
  mealLabel: (meal: string) => string;
  /** Guests who asked for an accessible seat; chip absent at zero. */
  accessCount?: number;
  accessOnly?: boolean;
  onAccessToggle?: (next: boolean) => void;
  /** Rebuild38: Add is persistent beside search in this sticky
   * bar — never buried under the list in a disclosure. */
  onAddGuests?: () => void;
  addOpen?: boolean;
}) {
  const { dict, lang } = useLang();
  const active = isGuestFilterActive(filter) || accessOnly;
  // Choice diet: a queue with nobody in it is not a choice. The
  // selected chip stays even at zero so the host can always leave.
  const visibleStatuses = GUEST_STATUS_FILTERS.filter(
    (status) => status === "all" || counts[status] > 0 || filter.status === status,
  );
  const chipStyle = (selected: boolean) =>
    selected
      ? { background: "var(--chrome-accent-solid)", color: "var(--ink-on-gold)", borderColor: "var(--chrome-accent-solid)" }
      : { borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" };
  const hasSecondary =
    options.meals !== null || options.tables !== null || options.groups !== null;

  return (
    <div
      className="sticky top-0 z-20 -mx-5 mt-4 border-y px-5 py-3"
      style={{
        background: "var(--neutral-1)",
        borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))",
      }}
    >
      <div className="flex items-center gap-2">
      <div className="relative min-w-0 flex-1">
        <input
          type="search"
          value={filter.query}
          onChange={(e) => onFilterChange({ ...filter, query: e.target.value })}
          placeholder={dict.guestFilterSearch}
          aria-label={dict.guestFilterSearch}
          className="min-h-11 w-full rounded-full border bg-transparent py-2 pe-11 ps-4 text-base"
          style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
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
      {onAddGuests && (
        <button
          type="button"
          data-add-guests-button
          aria-expanded={addOpen}
          onClick={onAddGuests}
          className="btn-gold min-h-11 shrink-0 rounded-full px-4 py-2 text-sm font-bold"
        >
          {dict.guestsAdd}
        </button>
      )}
      </div>

      {/* Queue chips: scroll on a phone, one line on desktop.
          44px targets; only queues with somebody in them. */}
      <div
        className="mt-2 flex gap-2 overflow-x-auto pb-1 lg:flex-wrap lg:overflow-visible"
        role="group"
        aria-label={dict.guests}
      >
        {visibleStatuses.map((status: GuestStatusFilter) => {
          const selected = filter.status === status;
          return (
            <button
              key={status}
              type="button"
              aria-pressed={selected}
              onClick={() => onFilterChange({ ...filter, status })}
              className="min-h-11 shrink-0 whitespace-nowrap rounded-full border px-4 py-2 text-sm font-semibold"
              style={chipStyle(selected)}
            >
              {dict[CHIP_LABEL[status]]}
            </button>
          );
        })}
        {accessCount > 0 && onAccessToggle && (
          <button
            type="button"
            aria-pressed={accessOnly}
            onClick={() => onAccessToggle(!accessOnly)}
            className="min-h-11 shrink-0 whitespace-nowrap rounded-full border px-4 py-2 text-sm font-semibold"
            style={chipStyle(accessOnly)}
          >
            {dict.accessRequestsTitle} · {formatFilterCount(accessCount, lang)}
          </button>
        )}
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
            onClick={() => {
              onAccessToggle?.(false);
              onFilterChange({
                query: "",
                status: "all",
                meal: null,
                table: null,
                group: null,
              });
            }}
            className="min-h-11 rounded-full border px-4 py-2 font-semibold"
            style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
          >
            {dict.guestFilterClear}
          </button>
        )}
      </div>
    </div>
  );
}
