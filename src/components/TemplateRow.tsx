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
 * in TemplateManageActions (the API call itself stays in the
 * parent — the three surfaces authenticate differently: the
 * dashboard uses hostFetch with the source event, /home uses the
 * account session, the picker does not manage at all).
 *
 * GUEST: nothing here reaches a guest. HOST: one row everywhere,
 * one set of words, one management pattern.
 */
import { useState, type CSSProperties } from "react";
import { translateKnownMessage } from "@/lib/i18n-client";
import { mealOptionsLine } from "@/lib/i18n-client";
import { formatShortDate } from "@/lib/i18n-core";
import { templateHallLine } from "@/lib/template-display";
import type { TemplateSummary } from "@/lib/templates";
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
        {templateHallLine(
          t,
          dict.templatesNoHall,
          dict.templatesTablesSeats,
          lang,
          dict.templatesSeatingOff,
        )}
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
 * The rename/delete two-tap controls, shared by the dashboard list
 * and /home (the picker does not manage — it previews and applies).
 * The parent owns the API call: onRename / onDelete throw on
 * failure (the error is shown here, in the current language) and
 * the parent reloads its list through onChanged on success.
 * Renaming to a name the library already has warns (E P7) but never
 * blocks — the host may keep two same-named templates if they want.
 */
export function TemplateManageActions({
  t,
  dict,
  onRename,
  onDelete,
  onChanged,
  isDuplicateName,
  buttonStyles,
}: {
  t: TemplateSummary;
  dict: Dict;
  onRename: (name: string) => Promise<void>;
  onDelete: () => Promise<void>;
  /** The parent reloads its list after a successful rename/delete. */
  onChanged: () => void;
  /** Optional duplicate-name checker, bound to the parent's list. */
  isDuplicateName?: (name: string) => boolean;
  /**
   * Optional button styling for a themed surface (the dashboard
   * passes its venue theme). Without it the buttons use the shared
   * gold/danger treatment (btn-gold + the Grand Hall burgundy).
   */
  buttonStyles?: {
    primary?: CSSProperties;
    danger?: CSSProperties;
    outline?: CSSProperties;
  };
}) {
  const [renaming, setRenaming] = useState(false);
  const [renameName, setRenameName] = useState("");
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const duplicateWarn =
    renaming && isDuplicateName && renameName.trim() !== t.name.trim() && isDuplicateName(renameName.trim());

  async function run(action: () => Promise<void>, done: () => void) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
      done();
      onChanged();
    } catch (err) {
      setError(
        err instanceof Error ? translateKnownMessage(err.message, dict) : dict.error,
      );
    } finally {
      setBusy(false);
    }
  }

  const primaryStyle = buttonStyles?.primary;
  const dangerStyle = buttonStyles?.danger ?? { background: "#6D1A2D", color: "#FFF6E8" };
  const outlineStyle = buttonStyles?.outline;
  const outlineClass = "rounded-full border px-4 py-2 text-sm font-bold";
  const primaryClass = primaryStyle
    ? "rounded-full px-4 py-2 text-sm font-bold disabled:opacity-50"
    : "btn-gold rounded-full px-4 py-2 text-sm font-bold disabled:opacity-50";

  if (renaming) {
    return (
      <div className="mt-2">
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={renameName}
            onChange={(e) => setRenameName(e.target.value)}
            maxLength={120}
            aria-label={dict.templateNameLabel}
            className="min-w-0 flex-1 rounded-full border px-4 py-2 text-sm"
            style={outlineStyle}
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() =>
                run(() => onRename(renameName.trim()), () => setRenaming(false))
              }
              disabled={!renameName.trim() || busy}
              className={primaryClass}
              style={primaryStyle}
            >
              {busy ? dict.loading : dict.templatesSaveName}
            </button>
            <button
              type="button"
              onClick={() => setRenaming(false)}
              className={outlineClass}
              style={outlineStyle}
            >
              {dict.templatesCancel}
            </button>
          </div>
        </div>
        {duplicateWarn && (
          <p className="mt-2 text-sm font-semibold">
            {dict.templatesDuplicateNameWarn.replace("{name}", renameName.trim())}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-2 text-sm font-semibold">
            {error}
          </p>
        )}
      </div>
    );
  }

  if (confirmingDelete) {
    return (
      <div className="mt-2">
        <p className="text-sm font-semibold">{dict.templatesDeleteConfirm}</p>
        <div className="mt-2 flex gap-2">
          <button
            type="button"
            onClick={() => run(onDelete, () => setConfirmingDelete(false))}
            disabled={busy}
            className="rounded-full px-4 py-2 text-sm font-bold disabled:opacity-50"
            style={dangerStyle}
          >
            {busy ? dict.loading : dict.templatesDeleteYes}
          </button>
          <button
            type="button"
            onClick={() => setConfirmingDelete(false)}
            className={outlineClass}
            style={outlineStyle}
          >
            {dict.templatesCancel}
          </button>
        </div>
        {error && (
          <p role="alert" className="mt-2 text-sm font-semibold">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="mt-2 flex flex-wrap gap-2">
      <button
        type="button"
        onClick={() => {
          setRenaming(true);
          setRenameName(t.name);
          setConfirmingDelete(false);
          setError(null);
        }}
        className={outlineClass}
        style={outlineStyle}
      >
        {dict.templatesRename}
      </button>
      <button
        type="button"
        onClick={() => {
          setConfirmingDelete(true);
          setRenaming(false);
          setError(null);
        }}
        className={outlineClass}
        style={outlineStyle}
      >
        {dict.templatesDelete}
      </button>
      {error && (
        <p role="alert" className="mt-2 w-full text-sm font-semibold">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * The simple text filter (E P7) every template list shows once it
 * exceeds ~5 rows. The parent owns the query state and filters with
 * filterTemplateSummaries (src/lib/template-display.ts); this is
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
