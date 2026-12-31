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
import type { Event, Guest, Venue, VenueTheme } from "@/lib/types";
// Lazy like every later step (lazy-steps): a static import here
// pulled the whole ticket (+ mascot) into the sealed first load
// of every guest, defeating the lazy EntryCard (finish3).
import { EntryCard } from "./lazy-steps";
import type { MapNotice } from "./HallStep";
import { worldCtaStyle } from "./world-cta";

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
    <section className="chrome-card rise mx-auto mt-10 max-w-md p-6 text-center">
      <p dir="auto" className="chrome-ink-2 break-words text-sm font-bold [overflow-wrap:anywhere]">
        {event.name}
      </p>
      <h2 className="font-extrabold tracking-tight mt-4 text-4xl">{dict.declinedTitle}</h2>
      {guestName && (
        <p data-addressee dir="auto" className="mt-3 break-words text-xl font-bold [overflow-wrap:anywhere]">
          {dict.ceremonyForGuest.replace("{name}", guestName)}
        </p>
      )}
      <p className="chrome-ink-2 mt-4 text-sm leading-relaxed">
        <bdi>{formatEventDate(date, lang)}</bdi> · <span dir="ltr">{formatEventTime(date, lang)}</span>
        {venue && (
          <>
            <br />
            {venueLine(venue, lang)}
          </>
        )}
      </p>
      <p className="chrome-ink-2 mt-4 text-sm leading-relaxed">{dict.declinedBody}</p>
      {notice && (
        <ErrorNotice
          title={notice.title}
          reason={notice.reason}
          action={notice.action}
          onDismiss={onDismissNotice}
        />
      )}
      <p className="chrome-ink-2 mx-auto mt-6 max-w-sm text-sm leading-relaxed">{dict.declinedChangeMindWhat}</p>
      <button
        type="button"
        onClick={onRejoin}
        disabled={busy}
        className="mt-8 min-h-12 rounded-full px-6 py-3.5 text-sm font-bold" style={worldCtaStyle(theme)}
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
  busy,
  declineArmed,
  notice,
  onDecline,
  onCancelDecline,
  onDismissNotice,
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
  /** Change of mind while waiting: the same two-tap decline as
   *  the invitation screen — waiting is never a trap with no way
   *  to say "can't make it" after all. */
  busy: boolean;
  declineArmed: boolean;
  notice: MapNotice | null;
  onDecline: () => void;
  onCancelDecline: () => void;
  onDismissNotice: () => void;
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
      <div className="chrome-card mx-auto mt-4 max-w-md p-4 text-center">
      <p className="flex items-center justify-center gap-2 text-sm font-semibold">
        <span
          className="inline-block h-2.5 w-2.5 animate-pulse rounded-full border motion-reduce:animate-none"
          style={{ background: "var(--vivid)", borderColor: "var(--vivid-deep)" }}
          aria-hidden
        />
        {dict.waitingLive}
      </p>
      {notice && (
        <ErrorNotice
          title={notice.title}
          reason={notice.reason}
          action={notice.action}
          onDismiss={onDismissNotice}
        />
      )}
      {declineArmed ? (
        <div className="mt-4 text-center">
          <p className="text-sm font-semibold">{dict.declineConfirmTitle}</p>
          <p className="chrome-ink-2 mt-1 text-sm leading-relaxed">{dict.declineConfirmBody}</p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={onDecline}
              disabled={busy}
              className="chrome-danger min-h-11 flex-1 rounded-full border px-4 py-2.5 text-sm font-bold"
            >
              {dict.declineConfirmYes}
            </button>
            <button
              type="button"
              onClick={onCancelDecline}
              className="min-h-11 flex-1 rounded-full px-4 py-2.5 text-sm font-bold" style={worldCtaStyle(theme)}
            >
              {dict.declineConfirmNo}
            </button>
          </div>
        </div>
      ) : (
        <p className="mt-1 text-center">
          <button
            type="button"
            onClick={onDecline}
            disabled={busy}
            className="chrome-ink-2 inline-flex min-h-11 items-center px-3 text-sm font-semibold underline underline-offset-4"
          >
            {dict.cantMakeIt}
          </button>
        </p>
      )}
      </div>
    </div>
  );
}
