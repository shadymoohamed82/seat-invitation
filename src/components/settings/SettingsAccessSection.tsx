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

export default function SettingsAccessSection({
  pinInput,
  setPinInput,
  pinSet,
  clearPin,
  setClearPin,
}: {
  pinInput: string;
  setPinInput: Dispatch<SetStateAction<string>>;
  pinSet: boolean;
  clearPin: boolean;
  setClearPin: Dispatch<SetStateAction<boolean>>;
}) {
  const { dict } = useLang();
  return (
        <div className="chrome-card mt-4 space-y-6 p-5">
          {/* v2.5 (B): the door PIN — optional, off by default. When
              set, the door page asks for it before checking anyone
              in; the PIN itself is never shown back. */}
          <div id="settings-pin" className="block">
            <span className="eyebrow chrome-ink-2">{dict.doorPinLabel}</span>
            <span className="mt-1 block text-xs chrome-ink-3">{dict.doorPinHint}</span>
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
                style={{ background: "var(--chrome-surface)", borderColor: "var(--chrome-line-strong)", color: "var(--chrome-ink)" }}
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
                    borderColor: clearPin ? "var(--chrome-danger)" : "var(--chrome-line-strong)",
                    color: clearPin ? "var(--chrome-danger)" : undefined,
                  }}
                >
                  {clearPin ? `${dict.remove} ✓` : dict.remove}
                </button>
              )}
            </div>
          </div>

        </div>
  );
}
