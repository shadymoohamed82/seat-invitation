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
  // v2.5 (B): "Ahmed Samir (2, 1)" said nothing — the list now reads
  // "seat 1 of 2 at T-03", so the host knows exactly which seat is
  // moving in a swap.
  const guestLabel = (g: GuestView) => {
    const seats = g.seats
      .map((s, i) =>
        dict.swapSeatOf
          .replace("{name} — ", "")
          .replace("{name}", "")
          .replace("{n}", String(i + 1))
          .replace("{total}", String(g.seats.length))
          .replace("{table}", s.tableLabel)
          .trim(),
      )
      .join(", ");
    return `${g.name} — ${seats}`;
  };
  // v1.5 (P0-2): the card and the two selects below use the venue's
  // surface, not fixed white — ivory text on white was unreadable on
  // Summit Hall.
  // v2.8 Wave 2: the rules panel's "Move" action scrolls here.
  return (
    <section
      id="swap"
      className="card-admin mt-6 p-4"
    >
      <h2 className="font-serif text-2xl font-semibold">{dict.swapSeats}</h2>
      <p className="mt-1 text-sm chrome-ink-2">{dict.swapSeatsHint}</p>
      {/* v2.5 (B): min-w-0 on the selects — a flex item will not shrink
          below its longest <option> otherwise, and the row overflowed,
          pushing the Swap button 77px off the left edge in RTL
          (verify-screens caught it). The button is shrink-0 so it
          keeps its width. */}
      {seatedGuests.length === 0 ? (
        <p className="mt-3 text-sm chrome-ink-2">{dict.noSeated}</p>
      ) : (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <select
          aria-label={dict.swapFirstGuest}
          value={swapA}
          onChange={(e) => onPickA(e.target.value)}
          className="min-w-0 flex-1 rounded-xl border px-3 py-2.5"
          style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
        >
          <option value="">{dict.chooseOption}</option>
          {seatedGuests.map((g) => (
            <option key={g.id} value={g.id}>
              {guestLabel(g)}
            </option>
          ))}
        </select>
        <select
          aria-label={dict.swapSecondGuest}
          value={swapB}
          onChange={(e) => onPickB(e.target.value)}
          className="min-w-0 flex-1 rounded-xl border px-3 py-2.5"
          style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
        >
          <option value="">{dict.chooseOption}</option>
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
          className="btn-gold shrink-0 rounded-full px-5 py-2.5 text-sm font-bold disabled:opacity-50"
        >
          {dict.swapSeats}
        </button>
        </div>
      )}
      {/* v2.23 (F7): a disabled Swap seats must say why. */}
      {!busy && seatedGuests.length > 0 && (!swapA || !swapB) && (
        <p className="mt-2 text-sm chrome-ink-2">{dict.swapPickFirst}</p>
      )}
    </section>
  );
}
