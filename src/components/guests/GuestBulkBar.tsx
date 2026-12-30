"use client";

/**
 * Bulk edit bar (Screen F; ATLAS W2-06 never-silent delta): acts
 * ONLY on the filtered+selected guests. Every action — group, meal,
 * remove — opens the preview sheet naming count + who + current
 * value first; nothing applies without that confirm. After applying,
 * a 30-second undo window runs here, and the recent-bulk-changes
 * history (host-visible audit) keeps the undo path afterwards.
 * Nothing is sent automatically anywhere.
 */
import { useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { formatFilterCount } from "@/components/guests/GuestFilterBar";
import {
  GuestBulkHistory,
  GuestBulkPreview,
  type BulkHistoryEntry,
} from "@/components/guests/GuestBulkPreview";
import type {
  BulkPreviewChange,
  BulkPreviewGuest,
} from "@/lib/shared/guest-bulk-preview";

export type BulkChange = BulkPreviewChange;

export default function GuestBulkBar({
  selectedCount,
  shownCount,
  previewGuests,
  hiddenSelected,
  mealOptions,
  mealLabel,
  working,
  notice,
  undoAuditId,
  undoSecondsLeft,
  history,
  onSelectShown,
  onClearSelection,
  onBulk,
  onUndo,
}: {
  selectedCount: number;
  shownCount: number;
  previewGuests: BulkPreviewGuest[];
  hiddenSelected: number;
  mealOptions: string[];
  mealLabel: (meal: string) => string;
  working: boolean;
  notice: string | null;
  undoAuditId: string | null;
  undoSecondsLeft: number;
  history: BulkHistoryEntry[];
  onSelectShown: () => void;
  onClearSelection: () => void;
  onBulk: (change: BulkChange) => void;
  onUndo: (auditId: string) => void;
}) {
  const { dict, lang } = useLang();
  const [groupText, setGroupText] = useState("");
  const [meal, setMeal] = useState<string>("");
  const [pending, setPending] = useState<BulkChange | null>(null);
  const count = formatFilterCount(selectedCount, lang);

  useEffect(() => {
    setPending(null);
  }, [selectedCount, hiddenSelected]);

  const pill =
    "min-h-11 rounded-full border px-4 py-2 font-semibold disabled:opacity-40";
  const hairline = { borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" };

  // Transform3: bulk is a selection tool — with nothing selected
  // it is one quiet line, not a card competing with the list.
  const quiet = selectedCount === 0 && !notice && !undoAuditId;
  return (
    <div
      data-bulk-bar={quiet ? "quiet" : "active"}
      className={quiet ? "mt-3 px-1" : "mt-3 rounded-2xl border p-3"}
      style={quiet ? undefined : hairline}
    >
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <strong aria-live="polite">
          {dict.guestSelectedCount.replace("{n}", count)}
        </strong>
        <button type="button" onClick={onSelectShown} disabled={shownCount === 0 || working} className={pill} style={hairline}>
          {dict.guestSelectShown}
        </button>
        {selectedCount > 0 && (
          <button type="button" onClick={onClearSelection} disabled={working} className={pill} style={hairline}>
            {dict.guestClearSelection}
          </button>
        )}
        {working && <span>{dict.guestBulkWorking}</span>}
      </div>

      {selectedCount > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <input
            value={groupText}
            onChange={(e) => setGroupText(e.target.value)}
            placeholder={dict.guestBulkGroupPlaceholder}
            aria-label={dict.guestBulkGroupPlaceholder}
            maxLength={40}
            className="min-h-11 w-52 rounded-full border bg-transparent px-4 py-2"
            style={hairline}
          />
          <button
            type="button"
            disabled={working}
            onClick={() => setPending({ action: "set-group", group: groupText.trim() === "" ? null : groupText.trim() })}
            className={pill}
            style={hairline}
          >
            {dict.guestBulkApplyGroup}
          </button>
          {mealOptions.length > 0 && (
            <>
              <select aria-label={dict.guestBulkMealLabel} value={meal} onChange={(e) => setMeal(e.target.value)} className="min-h-11 rounded-full border bg-transparent px-3 py-2" style={hairline}>
                <option value="">{dict.guestBulkNoMeal}</option>
                {mealOptions.map((option) => (
                  <option key={option} value={option}>{mealLabel(option)}</option>
                ))}
              </select>
              <button
                type="button"
                disabled={working}
                onClick={() => setPending({ action: "set-meal", meal: meal === "" ? null : meal })}
                className={pill}
                style={hairline}
              >
                {dict.guestBulkApplyMeal}
              </button>
            </>
          )}
          <button type="button" disabled={working} onClick={() => setPending({ action: "remove" })} className={`${pill} text-[var(--chrome-danger)]`} style={hairline}>
            {dict.guestBulkRemove}
          </button>
        </div>
      )}

      {notice && (
        <p className="mt-2 flex flex-wrap items-center gap-2 text-sm" aria-live="polite">
          <span>{notice}</span>
          {undoAuditId && undoSecondsLeft > 0 && (
            <>
              <button type="button" disabled={working} onClick={() => onUndo(undoAuditId)} className={pill} style={hairline}>
                {dict.guestBulkUndo}
              </button>
              <span>
                {dict.guestBulkUndoWindow.replace("{n}", formatFilterCount(undoSecondsLeft, lang))}
              </span>
            </>
          )}
        </p>
      )}

      <GuestBulkHistory entries={history} mealLabel={mealLabel} working={working} onUndo={onUndo} />

      {pending && (
        <GuestBulkPreview
          change={pending}
          guests={previewGuests}
          hiddenSelected={hiddenSelected}
          mealLabel={mealLabel}
          working={working}
          onConfirm={() => {
            const change = pending;
            setPending(null);
            onBulk(change);
          }}
          onCancel={() => setPending(null)}
        />
      )}
    </div>
  );
}
