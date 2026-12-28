"use client";

/**
 * Settings "Guests" group field (Details Wave 2 slice 6): how
 * guests pick their seats — the instant/approval dial with its
 * pending-queue disposition. Moved verbatim out of the old door
 * section when settings regrouped under Event/Guests/Door/Access;
 * the form still owns all state and the one save. The dial governs
 * shared-link replies as well as seat picks, so it stays reachable
 * for a confirmation-only general-link event; it hides only when
 * neither seating nor a general link gives it anything to govern.
 */
import type { Dispatch, SetStateAction } from "react";
import { useLang } from "@/components/LanguageProvider";

export default function SettingsGuestsSection({
  seatingNow,
  generalLink,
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
}: {
  seatingNow: boolean;
  generalLink: boolean;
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
}) {
  const { dict } = useLang();
  if (!seatingNow && !generalLink) return null;
  return (
        <div className="chrome-card mt-4 space-y-6 p-5">
          {/* v2.8 Wave 2 (control dial, §c.1): one setting, two modes,
              named in plain words. Instant is the default and the
              product as it works today; Approval sends every pick to
              the queue. The helper line says the workload out loud.
              Recovery2: the dial also governs shared-link replies,
              so a confirmation-only general-link organizer reaches it
              here; hidden only with neither seating nor general link. */}
          {(seatingNow || generalLink) && (
            <div id="settings-pick" className="block">
              <span className="eyebrow chrome-ink-2">{dict.dialTitle}</span>
            <div className="mt-2 space-y-2">
              <label className="flex items-start gap-2 rounded-xl border p-3" style={{ borderColor: "var(--chrome-line)" }}>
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
                  <span className="block text-sm chrome-ink-2">{dict.dialInstantHelp}</span>
                </span>
              </label>
              <label className="flex items-start gap-2 rounded-xl border p-3" style={{ borderColor: "var(--chrome-line)" }}>
                <input
                  type="radio"
                  name="pick-mode"
                  checked={pickMode === "approval"}
                  onChange={() => setPickMode("approval")}
                  className="mt-1"
                />
                <span>
                  <span className="block font-semibold">{dict.dialApproval}</span>
                  <span className="block text-sm chrome-ink-2">{dict.dialApprovalHelp}</span>
                  {/* v2.23 (F12): at 0 guests the workload line is
                      silly ("expect up to 0 requests") — the zero
                      case gets its own line. */}
                  <span className="mt-1 block text-sm chrome-ink-2">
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
              <div className="mt-2 rounded-xl border p-3" style={{ borderColor: "var(--chrome-line-strong)" }}>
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
                    <span className="text-xs chrome-ink-2">{dict.dialDispositionMessage}</span>
                    <input
                      value={dispositionMessage}
                      onChange={(e) => setDispositionMessage(e.target.value)}
                      placeholder={dict.dialDispositionMessagePlaceholder}
                      maxLength={200}
                      className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                      style={{ background: "var(--chrome-surface)", borderColor: "var(--chrome-line-strong)", color: "var(--chrome-ink)" }}
                    />
                  </label>
                )}
              </div>
            )}
            <label className="mt-3 block">
              <span className="text-xs chrome-ink-2">{dict.dialExpectation}</span>
              <span className="mt-1 block text-xs chrome-ink-3">{dict.dialExpectationHint}</span>
              <input
                value={approvalExpectation}
                onChange={(e) => setApprovalExpectation(e.target.value)}
                placeholder={dict.dialExpectationPlaceholder}
                maxLength={200}
                className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                style={{ background: "var(--chrome-surface)", borderColor: "var(--chrome-line-strong)", color: "var(--chrome-ink)" }}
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
                <span className="block text-sm chrome-ink-2">{dict.dialAutoCleanHelp}</span>
              </span>
            </label>
            <p className="mt-2 text-xs chrome-ink-3">{dict.dialDeadlineRule}</p>
            </div>
          )}
        </div>
  );
}
