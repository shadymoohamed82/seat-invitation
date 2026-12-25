"use client";

/**
 * Guest journey, side steps — declined and waiting.
 *
 * Declined: the guest said they can't make it; the button lets them
 * undo it (rejoin) instead of a dead end.
 *
 * Waiting room: the guest came through the general link and the host
 * hasn't approved them yet. No seat map, no booking — the page
 * updates by itself when they're approved. Design44 lane B: the
 * guest keeps the real EntryCard ticket surface (event, own name,
 * party) in its awaitingApproval state — no fake seat, no entry
 * code, no QR ghost, no confirmed words — and the live line below
 * says the page is watching. On approval the flow swaps in the
 * confirmed card (QR only if the door is QR mode).
 */
import { useLang } from "@/components/LanguageProvider";
import { ErrorNotice, SansDigits } from "@/components/ui";
import { formatEventDate, formatEventTime, venueLine } from "@/lib/i18n-client";
import { eyebrowGold, type Event, Guest, Venue, VenueTheme } from "@/lib/types";
// Lazy like every later step (lazy-steps): a static import here
// pulled the whole ticket (+ mascot) into the sealed first load
// of every guest, defeating the lazy EntryCard (finish3).
import { EntryCard } from "./lazy-steps";
import type { MapNotice } from "./HallStep";

export function DeclinedScreen({
  event,
  venue,
  theme,
  guestName,
  busy,
  notice,
  onRejoin,
  onDismissNotice,
}: {
  event: Event;
  venue: Venue | null | undefined;
  theme: VenueTheme;
  /** The guest's own name, so the declined screen still addresses
   *  them. Optional: absent renders no name, never a fake one. */
  guestName?: string;
  busy: boolean;
  /** Wave 6 (K3): a failed rejoin sets this in the hook — the guest
   *  stays on this step, so the notice renders here, above the
   *  rejoin button, instead of nowhere. Same ErrorNotice pattern
   *  as HallStep / ConfirmStep / ChangeStep. */
  notice: MapNotice | null;
  onRejoin: () => void;
  onDismissNotice: () => void;
}) {
  const { dict, lang } = useLang();
  const date = new Date(event.date);
  return (
    <section className="rise mt-10 text-center">
      <p dir="auto" className="break-words text-sm font-bold [overflow-wrap:anywhere]" style={{ color: eyebrowGold(theme) }}>
        {event.name}
      </p>
      <h2 className="font-serif mt-4 text-4xl font-semibold">{dict.declinedTitle}</h2>
      {guestName && (
        <p data-addressee dir="auto" className="mt-3 break-words font-serif text-xl font-semibold [overflow-wrap:anywhere]">
          {dict.ceremonyForGuest.replace("{name}", guestName)}
        </p>
      )}
      <p className="mt-4 text-sm opacity-80">
        <bdi>{formatEventDate(date, lang)}</bdi> · <span dir="ltr">{formatEventTime(date, lang)}</span>
        {venue && (
          <>
            <br />
            {venueLine(venue, lang)}
          </>
        )}
      </p>
      <p className="mt-4 text-sm opacity-80">{dict.declinedBody}</p>
      {notice && (
        <ErrorNotice
          title={notice.title}
          reason={notice.reason}
          action={notice.action}
          onDismiss={onDismissNotice}
        />
      )}
      <p className="mx-auto mt-6 max-w-sm text-sm opacity-80">{dict.declinedChangeMindWhat}</p>
      <button
        type="button"
        onClick={onRejoin}
        disabled={busy}
        className="btn-gold mt-8 min-h-11 rounded-full px-6 py-3.5 text-sm font-bold"
      >
        {dict.undoDecline}
      </button>
    </section>
  );
}

export function WaitingScreen({
  event,
  venue,
  guest,
  token,
  theme,
}: {
  event: Event;
  // Phase 3 (M3): null/undefined for a no-hall event — the venue
  // line hides when there is no venue.
  venue: Venue | null | undefined;
  /** The real general-link guest — their own name/party on the
   *  ticket, never a seat/code/QR before the host confirms. */
  guest: Guest;
  token: string;
  theme: VenueTheme;
}) {
  const { dict } = useLang();
  return (
    <div>
      <EntryCard
        guest={guest}
        event={event}
        venue={venue}
        theme={theme}
        seatsSummary=""
        qrUrl={null}
        token={token}
        hasSeating={false}
        awaitingApproval
      />
      <p className="mt-4 flex items-center justify-center gap-2 text-center text-sm font-semibold">
        <span
          className="inline-block h-2.5 w-2.5 animate-pulse rounded-full motion-reduce:animate-none"
          style={{ background: theme.gold }}
          aria-hidden
        />
        {dict.waitingLive}
      </p>
    </div>
  );
}
