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
import { useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { CopyButton } from "@/components/ui";
import { hostFetch } from "@/lib/host-client";

export default function SettingsAccessSection({
  eventId,
  pinInput,
  setPinInput,
  pinSet,
  clearPin,
  setClearPin,
}: {
  eventId: string;
  pinInput: string;
  setPinInput: Dispatch<SetStateAction<string>>;
  pinSet: boolean;
  clearPin: boolean;
  setClearPin: Dispatch<SetStateAction<boolean>>;
}) {
  const { dict } = useLang();
  const [doorLink, setDoorLink] = useState<string | null>(null);
  const [doorBusy, setDoorBusy] = useState(false);
  async function createDoorLink() {
    setDoorBusy(true);
    try {
      const res = await hostFetch(`/api/events/${eventId}/door-credential`, eventId, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.doorLink) setDoorLink(data.doorLink);
    } finally { setDoorBusy(false); }
  }
  async function revokeDoorLink() {
    setDoorBusy(true);
    try {
      await hostFetch(`/api/events/${eventId}/door-credential`, eventId, { method: "DELETE" });
      setDoorLink(null);
    } finally { setDoorBusy(false); }
  }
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

          {/* Security A: the door link — the door team's own
              credential. Shown once; a new link kills the old. */}
          <div id="settings-door-link" className="block">
            <span className="eyebrow chrome-ink-2">{dict.doorLinkLabel}</span>
            <span className="mt-1 block text-xs chrome-ink-3">{dict.doorLinkHint}</span>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button type="button" onClick={createDoorLink} disabled={doorBusy}
                className="pill-action rounded-full border px-3 py-2 text-xs font-semibold"
                style={{ borderColor: "var(--chrome-line-strong)" }}>
                {dict.doorLinkCreate}
              </button>
              <button type="button" onClick={revokeDoorLink} disabled={doorBusy}
                className="pill-action rounded-full border px-3 py-2 text-xs font-semibold"
                style={{ borderColor: "var(--chrome-line-strong)" }}>
                {dict.doorLinkRevoke}
              </button>
            </div>
            {doorLink && (
              <div className="mt-3">
                <p className="text-xs chrome-ink-3">{dict.doorLinkCreated}</p>
                <div className="mt-2 flex items-center gap-2">
                  <code className="min-w-0 flex-1 break-all text-xs" dir="ltr">{doorLink}</code>
                  <CopyButton text={doorLink} label={dict.copyLink} />
                </div>
              </div>
            )}
          </div>

        </div>
  );
}
