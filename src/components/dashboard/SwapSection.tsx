"use client";

/** Swap two seated guests' seats (dashboard). */
import { useLang } from "@/components/LanguageProvider";
import type { GuestView, VenueTheme } from "@/lib/types";

export default function SwapSection({
  seatedGuests,
  swapA,
  swapB,
  onPickA,
  onPickB,
  onSwap,
  busy,
  theme,
}: {
  seatedGuests: GuestView[];
  swapA: string;
  swapB: string;
  onPickA: (guestId: string) => void;
  onPickB: (guestId: string) => void;
  onSwap: () => void;
  busy: boolean;
  theme: VenueTheme;
}) {
  const { dict } = useLang();
  const guestLabel = (g: GuestView) =>
    `${g.name} (${g.seats.map((s) => s.seatLabel).join(", ")})`;
  // v1.5 (P0-2): the card and the two selects below use the venue's
  // surface, not fixed white — ivory text on white was unreadable on
  // Summit Hall.
  return (
    <section
      className="mt-6 rounded-2xl border p-4"
      style={{ background: theme.surface, borderColor: `${theme.gold}44` }}
    >
      <h2 className="font-serif text-2xl font-semibold">{dict.swapSeats}</h2>
      <p className="mt-1 text-sm opacity-70">{dict.swapSeatsHint}</p>
      {seatedGuests.length === 0 ? (
        <p className="mt-3 text-sm opacity-70">{dict.noSeated}</p>
      ) : (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <select
          value={swapA}
          onChange={(e) => onPickA(e.target.value)}
          className="flex-1 rounded-xl border px-3 py-2.5"
          style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
        >
          <option value="">—</option>
          {seatedGuests.map((g) => (
            <option key={g.id} value={g.id}>
              {guestLabel(g)}
            </option>
          ))}
        </select>
        <select
          value={swapB}
          onChange={(e) => onPickB(e.target.value)}
          className="flex-1 rounded-xl border px-3 py-2.5"
          style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
        >
          <option value="">—</option>
          {seatedGuests.map((g) => (
            <option key={g.id} value={g.id}>
              {guestLabel(g)}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={onSwap}
          disabled={busy || !swapA || !swapB}
          className="btn-gold rounded-full px-5 py-2.5 text-sm font-bold disabled:opacity-50"
        >
          {dict.swapSeats}
        </button>
        </div>
      )}
    </section>
  );
}
