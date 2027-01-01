"use client";

/**
 * Bulk preview sheet + recent-bulk-changes history (ATLAS W2-06).
 * The sheet is the never-silent gate: count, who, current value,
 * and the filtered-out exclusion — confirm is the only way through.
 * History renders the host-visible audit rows (guests_bulk_*) with
 * an undo path that outlives the 30-second window.
 */
import { useEffect, useRef } from "react";
import { useLang } from "@/components/LanguageProvider";
import { formatFilterCount } from "@/components/guests/GuestFilterBar";
import {
  buildBulkPreview,
  type BulkPreviewChange,
  type BulkPreviewGuest,
} from "@/lib/shared/guest-bulk-preview";

export interface BulkHistoryEntry {
  auditId: string;
  action: "guests_bulk_updated" | "guests_bulk_undone";
  change: "set-group" | "set-meal" | "remove";
  value: string | null;
  count: number;
  names: string[];
  createdAt: string;
  undone: boolean;
}

export function GuestBulkPreview({
  change,
  guests,
  hiddenSelected,
  mealLabel,
  working,
  onConfirm,
  onCancel,
}: {
  change: BulkPreviewChange;
  /** Selected ∩ shown — exactly who would change. */
  guests: BulkPreviewGuest[];
  /** Selected but filtered out — named, never touched. */
  hiddenSelected: number;
  mealLabel: (meal: string) => string;
  working: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { dict, lang } = useLang();
  const preview = buildBulkPreview(guests, change);
  const n = formatFilterCount(preview.count, lang);
  const confirmRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    confirmRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  const valueLabel =
    change.action === "set-group"
      ? change.group
      : change.action === "set-meal" && change.meal
        ? mealLabel(change.meal)
        : null;
  const heading =
    change.action === "remove"
      ? dict.guestBulkPreviewRemove
      : change.action === "set-group"
        ? valueLabel
          ? dict.guestBulkPreviewGroup.replace("{value}", valueLabel)
          : dict.guestBulkPreviewGroupClear
        : valueLabel
          ? dict.guestBulkPreviewMeal.replace("{value}", valueLabel)
          : dict.guestBulkPreviewMealClear;
  const confirmLabel =
    change.action === "remove"
      ? dict.guestBulkConfirmRemove.replace("{n}", n)
      : preview.count === 1
        ? dict.guestBulkConfirmOne
        : dict.guestBulkConfirm.replace("{n}", n);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[color-mix(in_srgb,var(--chrome-ink)_5%,transparent)]0 p-3 sm:items-center"
      role="presentation"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={
          preview.count === 1
            ? dict.guestBulkPreviewTitleOne
            : dict.guestBulkPreviewTitle.replace("{n}", n)
        }
        className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border bg-[var(--neutral-1)] p-5 text-start shadow-xl"
        style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="chrome-title text-xl">
          {preview.count === 1
            ? dict.guestBulkPreviewTitleOne
            : dict.guestBulkPreviewTitle.replace("{n}", n)}
        </h3>
        <p className="mt-2 text-sm font-semibold">{heading}</p>
        <ul className="mt-3 divide-y" style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}>
          {preview.rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-sm">
              <span className="font-semibold">{row.name}</span>
              {!row.removing && (
                <span className="chrome-ink-2">
                  {dict.guestBulkPreviewFrom.replace(
                    "{value}",
                    row.from
                      ? change.action === "set-meal"
                        ? mealLabel(row.from)
                        : row.from
                      : dict.guestBulkPreviewNone,
                  )}
                </span>
              )}
            </li>
          ))}
        </ul>
        {hiddenSelected > 0 && (
          <p className="mt-3 text-sm font-semibold" aria-live="polite">
            {hiddenSelected === 1
              ? dict.guestBulkPreviewHiddenOne
              : dict.guestBulkPreviewHidden.replace(
                  "{n}",
                  formatFilterCount(hiddenSelected, lang),
                )}
          </p>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            ref={confirmRef}
            type="button"
            disabled={working || preview.count === 0}
            onClick={onConfirm}
            className="btn-secondary min-h-11 rounded-full border px-5 py-2 font-bold disabled:opacity-40"
            style={{
              borderColor: change.action === "remove" ? "var(--chrome-danger-hairline)" : "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))",
              color: change.action === "remove" ? "var(--chrome-danger)" : undefined,
            }}
          >
            {working ? dict.guestBulkWorking : confirmLabel}
          </button>
          <button
            type="button"
            disabled={working}
            onClick={onCancel}
            className="btn-secondary min-h-11 rounded-full border px-5 py-2 font-semibold disabled:opacity-40"
            style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
          >
            {dict.cancel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function GuestBulkHistory({
  entries,
  mealLabel,
  working,
  onUndo,
}: {
  entries: BulkHistoryEntry[];
  mealLabel: (meal: string) => string;
  working: boolean;
  onUndo: (auditId: string) => void;
}) {
  const { dict, lang } = useLang();
  if (entries.length === 0) return null;
  const line = (e: BulkHistoryEntry) => {
    const names = e.names.slice(0, 6).join(lang === "ar" ? "، " : ", ") +
      (e.names.length > 6 ? "…" : "");
    const n = formatFilterCount(e.count, lang);
    const tpl =
      e.action === "guests_bulk_undone"
        ? dict.guestBulkHistoryUndone
        : e.change === "remove"
          ? dict.guestBulkHistoryRemove
          : e.change === "set-group"
            ? e.value
              ? dict.guestBulkHistoryGroup
              : dict.guestBulkHistoryGroupClear
            : e.value
              ? dict.guestBulkHistoryMeal
              : dict.guestBulkHistoryMealClear;
    const line = tpl
      .replace("{value}", e.value ? (e.change === "set-meal" ? mealLabel(e.value) : e.value) : "")
      .replace("{n}", n)
      .replace("{names}", names);
    // Names join at read time (privacy slice A); when none resolve
    // (guests since removed/erased) the count stands alone — no
    // dangling colon where the names used to be.
    return names ? line : line.replace(/[:：]\s*$/, "").trimEnd();
  };
  return (
    <details className="mt-3 text-sm">
      <summary className="min-h-11 cursor-pointer py-2 font-semibold">
        {dict.guestBulkHistory}
      </summary>
      <ul className="space-y-2">
        {entries.map((e) => (
          <li key={e.auditId} className="flex flex-wrap items-center gap-2">
            <span>{line(e)}</span>
            {e.action === "guests_bulk_updated" && !e.undone && (
              <button
                type="button"
                disabled={working}
                onClick={() => onUndo(e.auditId)}
                className="min-h-11 rounded-full border px-4 py-2 font-semibold disabled:opacity-40"
                style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
              >
                {dict.guestBulkUndo}
              </button>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}
