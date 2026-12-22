"use client";

/**
 * VIP assign (dashboard) — the host books FOR the guest in advance.
 * The host picks an unseated guest here, then taps their seat on the
 * hall map above; the guest's link then shows the reserved seat and
 * only asks them to confirm (+ meal). One line says what VIP means
 * and what to do next — a first-time host must not have to guess.
 *
 * TWO-TAP (v1.4): tapping a seat only SELECTS it (gold ring). Nothing
 * is assigned until the host presses Reserve — a stray tap on the map
 * used to book a seat immediately, with no way to notice before it
 * happened.
 */
import { useLang } from "@/components/LanguageProvider";
import { formatPartyPeople, seatDisplayLabel, seatNoun } from "@/lib/i18n-client";
import type { GuestView, SeatView, VenueTheme } from "@/lib/types";

export default function VipAssign({
  unseatedGuests,
  guestCount,
  assignGuestId,
  onPickGuest,
  selectedSeat,
  onConfirm,
  onCancel,
  busy,
  theme,
}: {
  unseatedGuests: GuestView[];
  /** Total guests on the event — tells a real empty state from "no
      guests at all" (v1.5 P1-2). */
  guestCount: number;
  assignGuestId: string;
  onPickGuest: (guestId: string) => void;
  /** The seat the host tapped on the map — selected, not yet assigned. */
  selectedSeat: SeatView | null;
  onConfirm: () => void;
  onCancel: () => void;
  busy: boolean;
  theme: VenueTheme;
}) {
  const { dict, lang } = useLang();
  // v1.5 (P0-2): the card below uses the venue's surface, not fixed
  // white — ivory text on white was unreadable on Summit Hall.
  return (
    <section
      id="vip"
      className="card-admin mt-6 p-4"
    >
      <h2 className="font-serif text-2xl font-semibold">
        {dict.vip} — {dict.assignSeat}
      </h2>
      <p className="mt-1 text-sm chrome-ink-2">{dict.vipWhat}</p>
      {unseatedGuests.length === 0 ? (
        <p className="mt-3 text-sm chrome-ink-2">
          {guestCount === 0 ? dict.noGuestsSeats : dict.noUnseated}
        </p>
      ) : (
        <>
          {/* v1.5 (P2-4): the label is now associated with the select
              (htmlFor/id) so screen readers announce what it picks. */}
          <label htmlFor="vip-guest-select" className="mt-3 block text-sm font-semibold">{dict.vipPickGuest}</label>
          <select
            aria-label={dict.vipPickGuest}
            id="vip-guest-select"
            value={assignGuestId}
            onChange={(e) => onPickGuest(e.target.value)}
            className="mt-2 w-full rounded-xl border px-3 py-2.5"
            style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
          >
            <option value="">{dict.chooseOption}</option>
            {unseatedGuests.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({formatPartyPeople(g.partySize, lang)})
              </option>
            ))}
          </select>
          {assignGuestId && !selectedSeat && (
            <p className="mt-2 text-sm font-semibold">{dict.vipTapSeat}</p>
          )}
          {/* v2.5 (B): VIP for a group of 3 used to book ONE seat with
              no explanation. VIP assigns one seat at a time — for a
              group, the host assigns one seat per guest. */}
          {(() => {
            const picked = unseatedGuests.find((g) => g.id === assignGuestId);
            return picked && picked.partySize > 1 ? (
              <p className="mt-2 text-sm chrome-ink-2">
                {dict.vipGroupExplain
                  // "{n}" appears twice (group size, seats to assign):
                  // replaceAll, or the second one renders literally.
                  .replaceAll("{n}", String(picked.partySize))
                  .replace("{seatWord}", seatNoun(picked.partySize, lang))}
              </p>
            ) : null;
          })()}
          {assignGuestId && selectedSeat && (
            <div className="mt-3 rounded-xl border p-3" style={{ background: theme.bg, borderColor: `${theme.gold}66` }}>
              <p className="text-sm font-semibold">
                {dict.vipSelectedSeat}:{" "}
                {seatDisplayLabel(selectedSeat.tableKind, selectedSeat.tableLabel, selectedSeat.label, dict)}
              </p>
              <p className="mt-1 text-xs chrome-ink-2">{dict.vipConfirmWhat}</p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={onConfirm}
                  disabled={busy}
                  className="btn-gold rounded-full px-4 py-2 text-sm font-bold disabled:opacity-50"
                >
                  {dict.vipConfirmAssign}
                </button>
                <button
                  type="button"
                  onClick={onCancel}
                  disabled={busy}
                  className="rounded-full border px-4 py-2 text-sm font-semibold disabled:opacity-50"
                  style={{ borderColor: `${theme.gold}88` }}
                >
                  {dict.vipCancelSelection}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
