"use client";

/**
 * One template row in the picker list — extracted verbatim from
 * TemplatePicker.tsx (step 2, feature boundaries, 2c).
 *
 * No behaviour change: the component, its props and its copy are
 * byte-identical to the inline version; only the home moved, so the
 * picker file stays under the clean-code file cap.
 */
import type { ReactNode } from "react";
import { SeatMap } from "@/components/SeatMap";
import { expandTablePreviews } from "@/lib/shared/table-preview";
import { TemplateRowContent } from "@/components/TemplateRow";
import type { HallFeature } from "@/lib/types";
import type { TableWithSeats, VenueTheme } from "@/lib/types";
import type { TemplateSummary } from "@/lib/shared/template-types";
import type { Dict, Lang } from "@/lib/i18n-client";

/**
 * One template row in the picker list (Phase 3, M6: exported so
 * tests can render it without the fetch). The row content is the
 * ONE shared rendering (TemplateRowContent — name, hall line,
 * meals, rules note, created/source meta), so the picker, the
 * dashboard list and /home can never drift apart again. The row
 * tap expands the preview (children, rendered below the button
 * inside the same list item); applying happens from the preview's
 * "Use this setup" button, never from the row itself.
 */
export function TemplatePickerRow({
  t,
  dict,
  lang = "en",
  selected,
  disabled,
  onSelect,
  displayName,
  displayDesc,
  layout,
  children,
}: {
  t: TemplateSummary;
  dict: Dict;
  /** Step 5 (D4 follow-up): the current language, for the venue
   * name in the hall line — defaults to "en" for bare renders. */
  lang?: Lang;
  selected: boolean;
  disabled: boolean;
  /** Step 6 (E P4): the row tap — the picker toggles the preview. */
  onSelect: (id: string) => void;
  /**
   * Step 5 (D3): a starter row shows its localized name +
   * description from the dictionary instead of the summary's
   * English fallback name and meal names — the starter is product
   * copy, not host data, so it renders in the current language.
   * Absent = an owned row, unchanged (host name + meal names).
   */
  displayName?: string;
  displayDesc?: string;
  /**
   * Step 7 (integration round, F P3): the template's hall as a
   * mini twin map, rendered at the top of the row — a template's
   * hall is its identity, and the row used to hide it until the
   * preview was expanded. Absent = no map (hall-less template,
   * or a venue the creation flow does not carry, e.g. a custom
   * hall — the expanded preview still shows that hall from the
   * snapshot).
   */
  layout?: {
    tables: TableWithSeats[];
    theme: VenueTheme;
    features: HallFeature[] | null;
  };
  /** Step 6 (E P4): the expanded preview, rendered below the row. */
  children?: ReactNode;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(t.id)}
        disabled={disabled}
        aria-pressed={selected}
        aria-expanded={children !== undefined && children !== null}
        className="w-full overflow-hidden rounded-xl border p-3 text-start disabled:opacity-50"
        style={{
          borderColor: selected ? "#C9A227" : "#C9A22744",
          borderWidth: selected ? 2 : 1,
          background: selected ? "#C9A22714" : "transparent",
        }}
      >
        {layout && (
          <div
            className="mb-3 overflow-hidden rounded-xl"
            style={{ background: layout.theme.bg }}
          >
            <SeatMap
              tables={expandTablePreviews(layout.tables)}
              theme={layout.theme}
              features={layout.features}
              compact
              showLegend={false}
            />
          </div>
        )}
        <TemplateRowContent
          t={t}
          dict={dict}
          lang={lang}
          displayName={displayName}
          displayDesc={displayDesc}
        />
      </button>
      {children}
    </li>
  );
}
