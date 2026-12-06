"use client";

/**
 * Door mode — the host's door rule, changeable in Settings after
 * creation (full-team round, Phase 2, design-door-mode §1 + §7).
 *
 * A separate, props-driven component (like DeadlineDispositionForm)
 * so the control is testable without mounting the whole settings
 * form: SettingsForm owns the state and the save; this renders the
 * two radio cards, the lock, and the notices.
 *
 * - Two radio cards, same wording as the create-flow picker
 *   (dict.doorModeQr/QrHelp/NameList/NameListHelp).
 * - Mid-night lock: once the first guest has entered (`locked`),
 *   the radios are disabled and the lock reason is shown plainly
 *   (dict.doorModeLocked) — the server refuses the change with
 *   409 DOOR_MODE_LOCKED too, so a direct API call cannot bypass
 *   the UI either.
 * - The consequence is shown BEFORE the host saves, in the same
 *   pattern as the time-change notice (v2.5 A10 — "guests are not
 *   told automatically"): name-list → QR shows
 *   dict.doorModeReopenNotice (guests must re-open their link for
 *   the QR); QR → name-list shows dict.doorModeQrStillWorks (cards
 *   already issued still work). After a successful save the same
 *   notice is shown again from `justChanged`, so the host sees it
 *   after the mode has actually moved.
 * - Never automatic sending: the notice tells the HOST to inform
 *   guests themselves (WhatsApp, as today). Nothing here sends
 *   anything to any guest.
 *
 * GUEST: nothing changes on this screen — the guest's entry card
 * follows the mode (EntryCard renders the QR card in 'qr', the
 * name card in 'name-list'); after a name-list → QR switch the
 * guest re-opens their link and the QR card is back, same entry
 * code, same seat.
 * HOST: the rule is one tap, the lock reason is plain, and the
 * re-open consequence is written on the screen before saving.
 * SHADY (operator): the host is told, in both languages, that
 * guests are NOT told automatically — the re-open is the host's
 * job, never a silent product action.
 */
import { useLang } from "@/components/LanguageProvider";
import type { DoorMode, VenueTheme } from "@/lib/types";

export default function DoorModeSection({
  value,
  savedValue,
  locked,
  justChanged,
  theme,
  onChange,
}: {
  /** The mode currently selected in the form (may be unsaved). */
  value: DoorMode;
  /** The mode as last saved / loaded from the server. */
  savedValue: DoorMode;
  /** True once the first guest has entered — the rule is frozen. */
  locked: boolean;
  /** The change the last save actually persisted, if any. */
  justChanged: { from: DoorMode; to: DoorMode } | null;
  theme: VenueTheme;
  onChange: (mode: DoorMode) => void;
}) {
  const { dict } = useLang();

  // The notice for a pending (unsaved) switch, and for the switch
  // the last save just persisted — same copy, same keys, shown in
  // both moments so the host sees the consequence before AND after.
  const pending =
    value !== savedValue && !locked
      ? { from: savedValue, to: value }
      : null;
  const shown = pending ?? justChanged;
  const notice =
    shown?.from === "name-list" && shown?.to === "qr"
      ? dict.doorModeReopenNotice
      : shown?.from === "qr" && shown?.to === "name-list"
        ? dict.doorModeQrStillWorks
        : null;

  const card = (mode: DoorMode, label: string, help: string) => (
    <label
      className="flex items-start gap-2 rounded-xl border p-3"
      style={{ borderColor: `${theme.gold}44` }}
    >
      <input
        type="radio"
        name="door-mode"
        checked={value === mode}
        disabled={locked}
        onChange={() => onChange(mode)}
        className="mt-1"
      />
      <span>
        <span className="block font-semibold">{label}</span>
        <span className="block text-sm opacity-70">{help}</span>
      </span>
    </label>
  );

  return (
    <div className="block">
      <span className="eyebrow opacity-70">{dict.doorModeTitle}</span>
      <span className="mt-1 block text-xs opacity-60">{dict.doorModeHelp}</span>
      <div className="mt-2 space-y-2">
        {card("qr", dict.doorModeQr, dict.doorModeQrHelp)}
        {card("name-list", dict.doorModeNameList, dict.doorModeNameListHelp)}
      </div>
      {locked && (
        <p className="mt-2 text-sm font-semibold">{dict.doorModeLocked}</p>
      )}
      {notice && (
        <p className="mt-2 text-sm font-semibold">{notice}</p>
      )}
    </div>
  );
}
