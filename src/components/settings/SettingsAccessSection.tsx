"use client";

/**
 * Settings "Access" group (Details Wave 2 slice 6): who may open
 * the door page — the door PIN — and, at the end of the last
 * group, the form's one save button. Both moved verbatim out of
 * the old door section when settings regrouped under
 * Event/Guests/Door/Access; the save still persists the whole
 * form through the same action, exactly as before.
 */
import type { Dispatch, SetStateAction } from "react";
import { useLang } from "@/components/LanguageProvider";
import { PendingSpinner } from "@/components/ui";
import type { VenueTheme } from "@/lib/types";

export default function SettingsAccessSection({
  theme,
  pinInput,
  setPinInput,
  pinSet,
  clearPin,
  setClearPin,
  save,
  saving,
  name,
  date,
}: {
  theme: VenueTheme;
  pinInput: string;
  setPinInput: Dispatch<SetStateAction<string>>;
  pinSet: boolean;
  clearPin: boolean;
  setClearPin: Dispatch<SetStateAction<boolean>>;
  save: () => void;
  saving: boolean;
  name: string;
  date: string;
}) {
  const { dict } = useLang();
  return (
        <div className="mt-4 space-y-6 rounded-2xl border p-5" style={{ background: theme.surface, borderColor: `${theme.gold}44` }}>
          {/* v2.5 (B): the door PIN — optional, off by default. When
              set, the door page asks for it before checking anyone
              in; the PIN itself is never shown back. */}
          <div id="settings-pin" className="block">
            <span className="eyebrow opacity-70">{dict.doorPinLabel}</span>
            <span className="mt-1 block text-xs opacity-60">{dict.doorPinHint}</span>
            <div className="mt-2 flex items-center gap-2">
              <input
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value.replace(/\D/g, "").slice(0, 8));
                  setClearPin(false);
                }}
                placeholder={pinSet ? "••••" : dict.doorPinPlaceholder}
                inputMode="numeric"
                dir="ltr"
                className="w-40 rounded-xl border px-3 py-2 text-sm"
                style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
              />
              {pinSet && (
                <button
                  type="button"
                  onClick={() => {
                    setClearPin((v) => !v);
                    setPinInput("");
                  }}
                  className="rounded-full border px-3 py-2 text-xs font-semibold"
                  style={{
                    borderColor: clearPin ? "#B3261E88" : `${theme.gold}88`,
                    color: clearPin ? "#B3261E" : undefined,
                  }}
                >
                  {clearPin ? `${dict.remove} ✓` : dict.remove}
                </button>
              )}
            </div>
          </div>

          {/* L-01: while saving the button keeps its colour, gains
              the sweep + spinner and names the verb; it is dimmed
              only when disabled for missing input, never while busy. */}
          <button
            type="button"
            onClick={save}
            disabled={saving || !name.trim() || !date}
            aria-busy={saving}
            className={`btn-gold w-full rounded-full px-5 py-3.5 text-sm font-bold tracking-wide ${saving ? "btn-shimmer" : "disabled:opacity-50"}`}
          >
            {saving ? (
              <span className="inline-flex items-center justify-center gap-2">
                <PendingSpinner />
                {dict.pendingSavingSettings}
              </span>
            ) : (
              dict.saveSettings
            )}
          </button>
          {!saving && (!name.trim() || !date) && (
            <p className="mt-2 text-center text-xs opacity-60">
              {dict.createNeedsDetails}
            </p>
          )}
        </div>
  );
}
