"use client";

/**
 * Guest import review section (feature-boundaries row 4D): the parsed
 * rows the host edits before saving, extracted verbatim from
 * GuestManager. State stays in GuestManager; this section only renders
 * and calls back.
 */
import { useLang } from "@/components/LanguageProvider";
import { ErrorNotice, PendingSpinner } from "@/components/ui";
import { translateKnownMessage } from "@/lib/i18n-client";
import type { ReviewRow } from "@/components/guests/guest-import-response";
import { TriangleAlert, X } from "lucide-react";

export default function GuestReviewSection({
  rows,
  onUpdateRow,
  onRemoveRow,
  error,
  onDismissError,
  onSave,
  saving,
  validCount,
  skippedCount,
  mealOptions,
  mealLabel,
  onTidy,
  tidyWorking,
  tidyNotice,
  tidyFailed,
  saveNotice,
}: {
  rows: ReviewRow[];
  onUpdateRow: (i: number, patch: Partial<ReviewRow>) => void;
  onRemoveRow: (i: number) => void;
  error: string | null;
  onDismissError: () => void;
  onSave: () => void;
  saving: boolean;
  validCount: number;
  skippedCount: number;
  mealOptions: string[];
  mealLabel: (meal: string) => string;
  onTidy: () => void;
  tidyWorking: boolean;
  tidyNotice: string | null;
  tidyFailed: boolean;
  saveNotice: string | null;
}) {
  const uncertainCount = rows.filter((r) => r.flags.includes("uncertain")).length;
  const { dict, lang } = useLang();
  const validPeople = rows
    .filter((r) => r.name.trim().length > 0)
    .reduce((n, r) => n + r.partySize, 0);
  const addLabel =
    lang === "ar"
      ? `إضافة ${validCount} دعوة · ${validPeople} شخص`
      : `Add ${validCount} invitations · ${validPeople} people`;
  const updateRow = onUpdateRow;

  return (
    <>
      {/* Review */}
      {rows.length > 0 && (
        <section className="mt-6 rounded-2xl border bg-[color-mix(in_srgb,var(--chrome-surface)_60%,transparent)] p-5" style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}>
          {/* v2.4 (item 7): counts ride in a sans span — in the serif
              heading, "(0)" read as "(o)". */}
          <h2 className="text-base font-bold">{dict.reviewTitle}</h2>
          {/* v2.6 (P2-2): the summary line forces the eye to the
              skipped rows before saving — no host saves a list
              believing 120 imported when 8 were skipped. */}
          <p className="mt-2 text-sm font-semibold">
            {dict.importSummary
              .replace("{total}", String(rows.length))
              .replace("{saved}", String(validCount))
              .replace("{skipped}", String(skippedCount))
              .replace("{duplicates}", String(rows.filter((r) => (r.warning ?? "").includes("more than once")).length))}
          </p>
          {skippedCount > 0 && (
            <p className="mt-1 text-sm">
              <a href="#skipped-rows" className="inline-flex min-h-11 items-center font-semibold underline">
                {dict.importSummaryAnchor}
              </a>
            </p>
          )}
          {uncertainCount > 0 && (
            <div className="mt-3">
              <button
                type="button"
                onClick={onTidy}
                disabled={tidyWorking}
                aria-busy={tidyWorking}
                className="btn-secondary rounded-full border px-4 py-2 text-sm font-semibold disabled:opacity-50"
                style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
              >
                {tidyWorking
                  ? dict.pasteTidyWorking
                  : dict.pasteTidy.replace("{n}", String(uncertainCount))}
              </button>
              <p className="mt-1 text-xs chrome-ink-2">{dict.pasteTidyPrivacy}</p>
            </div>
          )}
          {tidyNotice && (
            <p className="mt-2 text-sm font-semibold" role={tidyFailed ? "alert" : "status"}>
              {tidyNotice}
              {tidyFailed && (
                <button
                  type="button"
                  onClick={onTidy}
                  disabled={tidyWorking}
                  className="ms-2 font-bold underline underline-offset-4 disabled:opacity-50"
                >
                  {dict.tryAgain}
                </button>
              )}
            </p>
          )}
          <ul className="mt-3 space-y-2">
            {rows.map((row, i) => (
              <li
                key={i}
                id={!row.name.trim() && i === rows.findIndex((r) => !r.name.trim()) ? "skipped-rows" : undefined}
                className="rounded-xl bg-[color-mix(in_srgb,var(--chrome-ink)_5%,transparent)] p-2"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={row.name}
                    onChange={(e) => updateRow(i, { name: e.target.value })}
                    dir="auto"
                    aria-label={dict.guestNameLabel}
                    className="min-h-11 min-w-0 flex-1 rounded-lg border bg-[var(--chrome-surface)] px-3 py-2 text-base"
                    style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
                  />
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={row.partySize}
                    onChange={(e) => updateRow(i, { partySize: Number(e.target.value) || 1 })}
                    className="min-h-11 w-20 rounded-lg border bg-[var(--chrome-surface)] px-2 py-2 text-center text-base"
                    style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
                    aria-label={dict.partySize}
                  />
                  {/* v2.5 (A13/B): phone + group are editable on the
                      review screen, not silently dropped. */}
                  <input
                    value={row.phone ?? ""}
                    onChange={(e) => updateRow(i, { phone: e.target.value || null })}
                    placeholder={dict.phoneLabel}
                    dir="ltr"
                    className="min-h-11 w-36 rounded-lg border bg-[var(--chrome-surface)] px-3 py-2 text-base"
                    style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
                    aria-label={dict.phoneLabel}
                  />
                  <input
                    value={row.group ?? ""}
                    onChange={(e) => updateRow(i, { group: e.target.value || null })}
                    placeholder={dict.groupLabel}
                    dir="auto"
                    className="min-h-11 w-28 rounded-lg border bg-[var(--chrome-surface)] px-3 py-2 text-base"
                    style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
                    aria-label={dict.groupLabel}
                  />
                  {mealOptions.length > 0 && (
                    <select
                      value={row.meal ?? ""}
                      onChange={(e) => updateRow(i, { meal: e.target.value || null })}
                      className="min-h-11 rounded-lg border bg-[var(--chrome-surface)] px-3 py-2 text-base"
                      style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
                      aria-label={dict.pasteMealNone}
                    >
                      <option value="">{dict.pasteMealNone}</option>
                      {mealOptions.map((m) => (
                        <option key={m} value={m}>{mealLabel(m)}</option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    onClick={() => onRemoveRow(i)}
                    className="min-h-11 rounded-full px-3 py-1 text-sm font-bold text-[var(--chrome-danger)]"
                    aria-label={`${dict.remove}: ${row.name}`}
                  >
                    <X aria-hidden className="h-4 w-4" />
                  </button>
                </div>
                {row.flags.length > 0 && (
                  <p className="mt-1 flex flex-wrap gap-1 text-xs font-semibold">
                    {row.flags.includes("duplicate-in-list") && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-900">{dict.pasteFlagDuplicateList}</span>
                    )}
                    {row.flags.includes("duplicate-existing") && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-900">{dict.pasteFlagDuplicateExisting}</span>
                    )}
                    {row.flags.includes("uncertain") && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-900">{dict.pasteFlagUncertain}</span>
                    )}
                    {row.flags.includes("ai-assisted") && (
                      <span className="rounded-full bg-black/10 px-2 py-0.5">{dict.pasteFlagAi}</span>
                    )}
                  </p>
                )}
                {!row.name.trim() && (
                  <p data-row-error className="mt-1 flex items-start gap-1.5 text-sm font-semibold text-[var(--chrome-danger)]">
                    <TriangleAlert aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{dict.rowNoName} <span className="font-normal chrome-ink-2">({row.source})</span></span>
                  </p>
                )}
                {row.saveReason && (
                  <p data-row-error className="mt-1 flex items-start gap-1.5 text-sm font-semibold text-[var(--chrome-danger)]">
                    <TriangleAlert aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{translateKnownMessage(row.saveReason, dict)}</span>
                  </p>
                )}
                {row.warning && (
                  <p data-row-error className="mt-1 flex items-start gap-1.5 text-xs text-amber-800">
                    <TriangleAlert aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{translateKnownMessage(row.warning, dict)} <span className="chrome-ink-2">({row.source})</span></span>
                  </p>
                )}
              </li>
            ))}
          </ul>
          {error && (
            <ErrorNotice
              title={dict.errorTitle}
              reason={error}
              action={dict.errorNext}
              onDismiss={onDismissError}
            />
          )}
          {saveNotice && (
            <ErrorNotice
              title={dict.errorTitle}
              reason={saveNotice}
              onRetry={() => onSave()}
              retryBusy={saving}
            />
          )}
          <button
            type="button"
            onClick={onSave}
            disabled={saving || validCount === 0}
            aria-busy={saving}
            className={`btn-primary mt-4 w-full rounded-full px-5 py-3 text-sm font-bold ${saving ? "btn-shimmer" : "disabled:opacity-50"}`}
          >
            {saving ? (
              <span className="inline-flex items-center justify-center gap-2">
                <PendingSpinner />
                {dict.pendingSavingGuests}
              </span>
            ) : (
              addLabel
            )}
          </button>
          {skippedCount > 0 && (
            <p className="mt-2 text-center text-xs text-amber-800">
              {skippedCount} {skippedCount === 1 ? dict.lineSkippedOne : dict.linesSkipped}
            </p>
          )}
        </section>
      )}
    </>
  );
}
