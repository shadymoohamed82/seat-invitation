"use client";

/**
 * Settings "The door" group (row 5, slice 5G): pick-mode dial +
 * pending-queue disposition, door PIN, door mode, and the save
 * button that persists the whole form. Extracted verbatim from
 * SettingsForm; the form owns all state and the save action.
 */
import type { Dispatch, SetStateAction } from "react";
import { useLang } from "@/components/LanguageProvider";
import { PendingSpinner } from "@/components/ui";
import DoorModeSection from "@/components/settings/DoorModeSection";
import type { DoorMode, VenueTheme } from "@/lib/types";

export default function SettingsDoorSection({
  theme,
  seatingNow,
  pickMode,
  setPickMode,
  originalPickMode,
  pendingRequests,
  disposition,
  setDisposition,
  dispositionMessage,
  setDispositionMessage,
  approvalExpectation,
  setApprovalExpectation,
  autoApproveClean,
  setAutoApproveClean,
  guestCount,
  confirmedCount,
  pinInput,
  setPinInput,
  pinSet,
  clearPin,
  setClearPin,
  doorMode,
  setDoorMode,
  originalDoorMode,
  doorStarted,
  doorModeChanged,
  save,
  saving,
  name,
  date,
}: {
  theme: VenueTheme;
  seatingNow: boolean;
  pickMode: "instant" | "approval";
  setPickMode: Dispatch<SetStateAction<"instant" | "approval">>;
  originalPickMode: "instant" | "approval";
  pendingRequests: number;
  disposition: "approve-clean" | "approve-all" | "decline-all" | null;
  setDisposition: Dispatch<
    SetStateAction<"approve-clean" | "approve-all" | "decline-all" | null>
  >;
  dispositionMessage: string;
  setDispositionMessage: Dispatch<SetStateAction<string>>;
  approvalExpectation: string;
  setApprovalExpectation: Dispatch<SetStateAction<string>>;
  autoApproveClean: boolean;
  setAutoApproveClean: Dispatch<SetStateAction<boolean>>;
  guestCount: number;
  confirmedCount: number;
  pinInput: string;
  setPinInput: Dispatch<SetStateAction<string>>;
  pinSet: boolean;
  clearPin: boolean;
  setClearPin: Dispatch<SetStateAction<boolean>>;
  doorMode: DoorMode;
  setDoorMode: Dispatch<SetStateAction<DoorMode>>;
  originalDoorMode: DoorMode;
  doorStarted: boolean;
  doorModeChanged: { from: DoorMode; to: DoorMode } | null;
  save: () => void;
  saving: boolean;
  name: string;
  date: string;
}) {
  const { dict } = useLang();
  return (
    <>
        {/* Step 8 (F P6): "The door" — how guests pick their
            seats, the door PIN, the door rule. */}
        <p className="eyebrow mt-8" style={{ color: theme.gold }}>
          {dict.settingsGroupDoor}
        </p>
        <div className="mt-4 space-y-6 rounded-2xl border p-5" style={{ background: theme.surface, borderColor: `${theme.gold}44` }}>
          {/* v2.8 Wave 2 (control dial, §c.1): one setting, two modes,
              named in plain words. Instant is the default and the
              product as it works today; Approval sends every pick to
              the queue. The helper line says the workload out loud.
              Phase 3 (M5): hidden without seating — the dial governs
              seat picks, and there are none to govern. The stored
              pickMode survives untouched and applies again if seating
              turns back on. */}
          {seatingNow && (
            <div id="settings-pick" className="block">
              <span className="eyebrow opacity-70">{dict.dialTitle}</span>
            <div className="mt-2 space-y-2">
              <label className="flex items-start gap-2 rounded-xl border p-3" style={{ borderColor: `${theme.gold}44` }}>
                <input
                  type="radio"
                  name="pick-mode"
                  checked={pickMode === "instant"}
                  onChange={() => {
                    setPickMode("instant");
                    if (originalPickMode === "approval" && pendingRequests > 0) {
                      setDisposition("approve-clean");
                    }
                  }}
                  className="mt-1"
                />
                <span>
                  <span className="block font-semibold">{dict.dialInstant}</span>
                  <span className="block text-sm opacity-70">{dict.dialInstantHelp}</span>
                </span>
              </label>
              <label className="flex items-start gap-2 rounded-xl border p-3" style={{ borderColor: `${theme.gold}44` }}>
                <input
                  type="radio"
                  name="pick-mode"
                  checked={pickMode === "approval"}
                  onChange={() => setPickMode("approval")}
                  className="mt-1"
                />
                <span>
                  <span className="block font-semibold">{dict.dialApproval}</span>
                  <span className="block text-sm opacity-70">{dict.dialApprovalHelp}</span>
                  {/* v2.23 (F12): at 0 guests the workload line is
                      silly ("expect up to 0 requests") — the zero
                      case gets its own line. */}
                  <span className="mt-1 block text-sm opacity-70">
                    {guestCount === 0
                      ? dict.dialWorkloadZero
                      : dict.dialWorkload
                          .replace("{count}", String(guestCount))
                          .replace("{count}", String(guestCount))}
                  </span>
                </span>
              </label>
            </div>
            {/* §c.4: Instant → Approval applies to new picks only —
                confirmed bookings stand untouched. */}
            {pickMode !== originalPickMode && pickMode === "approval" && (
              <p className="mt-2 text-sm font-semibold">
                {dict.dialSwitchInstantKeep.replace("{count}", String(confirmedCount))}
              </p>
            )}
            {/* §c.4: Approval → Instant asks what happens to the
                pending queue — there is no silent choice, and the
                queue is empty afterwards by construction. */}
            {pickMode !== originalPickMode && pickMode === "instant" && pendingRequests > 0 && (
              <div className="mt-2 rounded-xl border p-3" style={{ borderColor: `${theme.gold}66` }}>
                <p className="text-sm font-semibold">
                  {dict.dialSwitchToInstant.replace("{count}", String(pendingRequests))}
                </p>
                <div className="mt-2 space-y-1">
                  {(
                    [
                      ["approve-clean", dict.dialDispositionClean],
                      ["approve-all", dict.dialDispositionAll],
                      ["decline-all", dict.dialDispositionDecline],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="flex items-start gap-2 text-sm">
                      <input
                        type="radio"
                        name="pick-mode-disposition"
                        checked={disposition === key}
                        onChange={() => setDisposition(key)}
                        className="mt-1"
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
                {(disposition === "approve-clean" || disposition === "decline-all") && (
                  <label className="mt-2 block">
                    <span className="text-xs opacity-70">{dict.dialDispositionMessage}</span>
                    <input
                      value={dispositionMessage}
                      onChange={(e) => setDispositionMessage(e.target.value)}
                      placeholder={dict.dialDispositionMessagePlaceholder}
                      maxLength={200}
                      className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                      style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
                    />
                  </label>
                )}
              </div>
            )}
            <label className="mt-3 block">
              <span className="text-xs opacity-70">{dict.dialExpectation}</span>
              <span className="mt-1 block text-xs opacity-60">{dict.dialExpectationHint}</span>
              <input
                value={approvalExpectation}
                onChange={(e) => setApprovalExpectation(e.target.value)}
                placeholder={dict.dialExpectationPlaceholder}
                maxLength={200}
                className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
              />
            </label>
            <label className="mt-3 flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={autoApproveClean}
                onChange={(e) => setAutoApproveClean(e.target.checked)}
                className="mt-1"
              />
              <span>
                <span className="block font-semibold">{dict.dialAutoClean}</span>
                <span className="block text-sm opacity-70">{dict.dialAutoCleanHelp}</span>
              </span>
            </label>
            <p className="mt-2 text-xs opacity-60">{dict.dialDeadlineRule}</p>
            </div>
          )}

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

          {/* Full-team round, Phase 2, door mode (design §1.2): the
              door rule lives in Settings, in the Door section
              directly under the door-PIN block — same two radio
              cards, same wording as the create-flow picker. It does
              NOT live on the dashboard or the door view: the door
              team does not choose the policy; the host does, before
              the night. The section shows the current mode, the
              mid-night lock once the door has started, and the
              re-open notice before (and after) a switch. */}
          <div id="settings-door">
          <DoorModeSection
            value={doorMode}
            savedValue={originalDoorMode}
            locked={doorStarted}
            justChanged={doorModeChanged}
            theme={theme}
            onChange={setDoorMode}
          />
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
    </>
  );
}
