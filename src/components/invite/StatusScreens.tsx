"use client";

/**
 * Guest journey, side steps — declined and waiting.
 *
 * Declined: the guest said they can't make it; the button lets them
 * undo it (rejoin) instead of a dead end.
 *
 * Waiting room: the guest came through the general link and the host
 * hasn't approved them yet. No seat map, no booking — the page
 * updates by itself when they're approved. The event details are
 * shown so the guest knows what they're waiting for, and the live
 * line says the page is watching.
 */
import { useLang } from "@/components/LanguageProvider";
import { ErrorNotice, SansDigits } from "@/components/ui";
import { formatEventDate, formatEventTime, venueLine } from "@/lib/i18n-client";
import type { Event, Venue, VenueTheme } from "@/lib/types";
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
      <p className="eyebrow" style={{ color: theme.gold }}>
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
        className="btn-gold mt-8 rounded-full px-6 py-3.5 text-sm font-bold"
      >
        {dict.undoDecline}
      </button>
    </section>
  );
}

export function WaitingScreen({
  event,
  venue,
  guestName,
  theme,
}: {
  event: Event;
  // Phase 3 (M3): null/undefined for a no-hall event — the venue
  // line hides when there is no venue.
  venue: Venue | null | undefined;
  guestName: string;
  theme: VenueTheme;
}) {
  const { dict, lang } = useLang();
  const date = new Date(event.date);
  const dateStr = formatEventDate(date, lang);
  const timeStr = formatEventTime(date, lang);

  return (
    <section className="rise mt-10 text-center">
      <p className="eyebrow" style={{ color: theme.gold }}>
        {event.name}
      </p>
      <h2 dir="auto" className="font-serif mt-4 break-words text-4xl font-semibold [overflow-wrap:anywhere]">
        {dict.waitingApprovalTitle}, <SansDigits text={guestName} />
      </h2>
      <p className="mt-4 text-sm opacity-80">{dict.waitingApprovalWhy}</p>
      <p className="mt-4 text-sm opacity-80">
        <bdi>{dateStr}</bdi> · <span dir="ltr">{timeStr}</span>
        {/* Phase 3 (M3): no venue line for a no-hall event. */}
        {venue && (
          <>
            <br />
            {venueLine(venue, lang)}
          </>
        )}
      </p>
      <p className="mt-4 flex items-center justify-center gap-2 text-sm font-semibold">
        <span
          className="inline-block h-2.5 w-2.5 animate-pulse rounded-full"
          style={{ background: theme.gold }}
          aria-hidden
        />
        {dict.waitingLive}
      </p>
      <p className="mt-2 text-sm font-semibold">{dict.waitingApprovalNext}</p>
    </section>
  );
}
