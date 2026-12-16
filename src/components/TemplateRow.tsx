"use client";

/**
 * The ONE template row (Step 6, integration round, E P6).
 *
 * Before this step the same row was rendered three times — the
 * creation-flow picker (TemplatePickerRow), the source-event
 * dashboard list (TemplatesSection) and /home (HomeTemplates) —
 * each with its own name + hall line + meals + rules rendering,
 * so the three lists could (and did) drift: the picker showed the
 * rules note only when rules existed, the dashboard always showed
 * it, /home never showed it, and none showed a created date or a
 * source-event name. All three surfaces now render
 * TemplateRowContent, and the rename/delete two-tap controls live
 * in TemplateManageActions (src/components/TemplateManageActions.tsx).
 * The API call itself stays in the parent — the three surfaces
 * authenticate differently: the dashboard uses hostFetch with the
 * source event, /home uses the account session, the picker does not
 * manage at all).
 *
 * GUEST: nothing here reaches a guest. HOST: one row everywhere,
 * one set of words, one management pattern.
 */
import { mealOptionsLine } from "@/lib/i18n-client";
import { formatShortDate } from "@/lib/i18n-core";
import { templateHallLine } from "@/lib/shared/template-display";
import { defaultChipsFor } from "@/lib/shared/default-chips";
import { isConfirmationOccasion } from "@/lib/shared/persona-defaults";
import type { TemplateSummary } from "@/lib/shared/template-types";
import type { Dict, Lang } from "@/lib/i18n-client";

/**
 * The row's content: name, hall line (venue · tables · seats, or
 * the no-hall line, or the seating-off line), meals (or "No meals"
 * — a blank line said nothing), the seating-rules note (shown,
 * never carried), and the meta line (created date + source-event
 * name, E P7). Starters (builtinKey) get no meta line — they ship
 * with the product and have no save date or source event.
 */
export function TemplateRowContent({
  t,
  dict,
  lang = "en",
  displayName,
  displayDesc,
  showMeta = true,
}: {
  t: TemplateSummary;
  dict: Dict;
  lang?: Lang;
  /**
   * Step 5 (D3): a starter row shows its localized name +
   * description from the dictionary instead of the summary's
   * English fallback name and meal names. Absent = an owned row
   * (host name + meal names).
   */
  displayName?: string;
  displayDesc?: string;
  /** False hides the created/source meta line (the picker shows it too — only a bare render skips it). */
  showMeta?: boolean;
}) {
  const created = new Date(t.createdAt);
  const dateStr = Number.isNaN(created.getTime())
    ? t.createdAt
    : formatShortDate(created, lang);
  const meta =
    !showMeta || t.builtinKey
      ? null
      : t.sourceEventName
        ? dict.templatesMetaFrom.replace("{date}", dateStr).replace("{name}", t.sourceEventName)
        : dict.templatesMetaDate.replace("{date}", dateStr);
  return (
    <>
      <span className="block font-bold">{displayName ?? t.name}</span>
      <span className="mt-0.5 block text-sm opacity-70">
        {templateHallLine(t, dict, lang)}
      </span>
      <span className="mt-0.5 block text-sm opacity-70">
        {displayDesc ??
          (t.meals.length > 0
            ? // D-1 fix (Step 6 fix): same class as the preview —
              // the row joined the English meal names raw, leaking
              // English into Arabic. mealOptionsLine renders each
              // meal in the UI language (EN fallback per item).
              mealOptionsLine(t.meals, t.mealsAr ?? [], lang)
            : dict.eventTypeSummaryNoMeals)}
      </span>
      {/* Wave 3 Slice 2 (W3-02): a starter's defaults as visible
          chips on the card itself — hall, meals, links, picks,
          door — derived from the summary, so the card can never
          promise what the snapshot does not hold. Owned rows keep
          their host words only. */}
      {t.builtinKey && (
        <span className="mt-2 flex flex-wrap gap-1.5">
          {defaultChipsFor(
            {
              hall: t.venueName !== null,
              seatingOff: t.seatingOff,
              mealCount: t.meals.length,
              linkMode: t.linkMode,
              pickMode: t.pickMode,
              doorMode: t.doorMode,
              household: t.builtinKey === "wedding",
              confirmationOnly: isConfirmationOccasion(t.builtinKey),
            },
            dict,
          ).map((chip) => (
            <span
              key={chip.key}
              data-chip={chip.key}
              className="rounded-full border px-2.5 py-1 text-xs font-semibold"
              style={{ borderColor: "#C9A22788" }}
            >
              {chip.label}
            </span>
          ))}
        </span>
      )}
      <span className="mt-0.5 block text-sm opacity-70">
        {t.rulesNotCarried > 0
          ? dict.templatesRulesLeft.replace("{count}", String(t.rulesNotCarried))
          : dict.templatesRulesNone}
      </span>
      {meta && <span className="mt-0.5 block text-xs opacity-60">{meta}</span>}
    </>
  );
}

/**
 * The simple text filter (E P7) every template list shows once it
 * exceeds ~5 rows. The parent owns the query state and filters with
 * filterTemplateSummaries (src/lib/shared/template-display.ts); this is
 * only the input, so the three lists filter identically.
 */
export function TemplateListFilter({
  query,
  onQuery,
  dict,
}: {
  query: string;
  onQuery: (query: string) => void;
  dict: Dict;
}) {
  return (
    <input
      type="search"
      value={query}
      onChange={(e) => onQuery(e.target.value)}
      placeholder={dict.templatesFilterPlaceholder}
      aria-label={dict.templatesFilterPlaceholder}
      className="mt-2 w-full rounded-full border px-4 py-2 text-sm"
    />
  );
}
