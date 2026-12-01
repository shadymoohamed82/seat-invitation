"use client";

/**
 * VIP assign (dashboard) — the host books FOR the guest in advance.
 * The host picks an unseated guest here, then taps their seat on the
 * hall map above; the guest's link then shows the reserved seat and
 * only asks them to confirm (+ meal). One line says what VIP means
 * and what to do next — a first-time host must not have to guess.
 */
import { useLang } from "@/components/LanguageProvider";
import type { GuestView, VenueTheme } from "@/lib/types";

export default function VipAssign({
  unseatedGuests,
  assignGuestId,
  onPickGuest,
  theme,
}: {
  unseatedGuests: GuestView[];
  assignGuestId: string;
  onPickGuest: (guestId: string) => void;
  theme: VenueTheme;
}) {
  const { dict } = useLang();
  return (
    <section
      className="mt-6 rounded-2xl border bg-white/60 p-4"
      style={{ borderColor: `${theme.gold}44` }}
    >
      <h2 className="font-serif text-2xl font-semibold">
        {dict.vip} — {dict.assignSeat}
      </h2>
      <p className="mt-1 text-sm opacity-70">{dict.vipWhat}</p>
      {unseatedGuests.length === 0 ? (
        <p className="mt-3 text-sm opacity-70">{dict.noUnseated}</p>
      ) : (
        <>
          <label className="mt-3 block text-sm font-semibold">{dict.vipPickGuest}</label>
          <select
            value={assignGuestId}
            onChange={(e) => onPickGuest(e.target.value)}
            className="mt-2 w-full rounded-xl border bg-white px-3 py-2.5"
            style={{ borderColor: `${theme.gold}66` }}
          >
            <option value="">—</option>
            {unseatedGuests.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({g.partySize})
              </option>
            ))}
          </select>
          {assignGuestId && (
            <p className="mt-2 text-sm font-semibold">{dict.vipTapSeat}</p>
          )}
        </>
      )}
    </section>
  );
}
